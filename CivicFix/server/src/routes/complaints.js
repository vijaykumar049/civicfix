import express from 'express';
import areaRoutes from './areas.js';
import { resolveEvidence, startCapture, validateUpload } from '../services/liveEvidence.js';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import {
  Complaint,
  Department,
  Ward,
  StatusHistory,
  Feedback,
  User,
  AIAnalysis,
  Attachment,
} from '../models/index.js';
import { COMPLAINT_CATEGORIES, COMPLAINT_PRIORITIES } from '../models/Complaint.js';
import { authenticate, optionalAuthenticate, requireRole } from '../middleware/auth.js';
import { storeUploadedImage } from '../services/imageService.js';
import { findPotentialDuplicates } from '../services/aiService.js';
import { notifyUser, broadcastComplaintEvent, notifyLinkedSupporters } from '../services/notificationService.js';
import { recordAudit } from '../services/auditService.js';
import { DEFAULT_VALIDATION_CONFIG, getValidationConfig } from '../config/validationConfig.js';
import { runComplaintValidationPipeline } from '../services/validationPipelineService.js';
import { evaluateFakeComplaint, updateUserReputation } from '../services/fakeDetectionService.js';
import { findSmartDuplicates, upvoteAndLinkDuplicate, mergeDuplicateComplaint } from '../services/duplicateService.js';
import { detectEmergencyPriority, dispatchEmergencyAlerts } from '../services/emergencyPriorityService.js';
import { haversineMeters, isPointInPolygon } from '../services/locationVerificationService.js';
import { computeSlaDeadline } from '../services/escalationService.js';
import { SUPPORTED_LANGUAGE_CODES } from '../config/languages.js';
import { localizeComplaintView, translateTextToEnglish } from '../services/multilingualService.js';

const router = express.Router();
router.use(areaRoutes);

const submissionLimiter = rateLimit({
  windowMs: DEFAULT_VALIDATION_CONFIG.submissionRateLimitWindowMs,
  max: DEFAULT_VALIDATION_CONFIG.submissionRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true',
  message: { error: 'Too many complaint submissions from this IP. Please try again later.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 12, fieldSize: 16384 },
});

router.post('/capture-session', requireRole('citizen', 'worker', 'officer'), async (req, res, next) => {
  try {
    const purpose = req.user.role === 'citizen' ? 'complaint_evidence' : 'resolution_evidence';
    res.status(201).json(await startCapture(req.user, purpose));
  } catch (error) { next(error); }
});

async function generateComplaintCode() {
  const count = await Complaint.countDocuments();
  const seq = String(count + 1).padStart(4, '0');
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `CFX-AP-2026-${seq}-${suffix}`;
}

function buildPlaceSummary({
  address = '',
  area = '',
  nearestLandmark = '',
  wardName = '',
  village = '',
  mandal = '',
  city = '',
  district = '',
  state = '',
  lat,
  lng,
  accuracyMeters,
  isPrivate = false,
}) {
  const parts = [];
  if (!isPrivate && nearestLandmark) parts.push(`Near ${nearestLandmark}`);
  if (!isPrivate && address) parts.push(address);
  else if (!isPrivate && area) parts.push(area);
  const placeLabels = isPrivate ? [wardName, mandal, city, district, state] : [village, wardName, mandal, city, district, state];
  for (const label of placeLabels) {
    if (label && !parts.some((p) => p.includes(label))) parts.push(label);
  }
  const base = parts.filter(Boolean).join(', ');
  if (isPrivate) return base || 'Local area (exact location hidden)';
  const coords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    ? `GPS ${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}${Number.isFinite(Number(accuracyMeters)) ? ` (±${Math.round(Number(accuracyMeters))} m)` : ''}`
    : '';
  return [base, coords ? `(${coords})` : ''].filter(Boolean).join(' ');
}

const LANDMARK_OSM_KEYS = new Set([
  'amenity', 'healthcare', 'tourism', 'historic', 'leisure',
  'shop', 'railway', 'public_transport', 'office', 'building', 'craft', 'aeroway',
]);

function pickNearestLandmark(lat, lng, photonFeatures = [], nominatimGeo = null) {
  const candidates = [];
  for (const f of photonFeatures || []) {
    const props = f?.properties || {};
    const coords = f?.geometry?.coordinates;
    const rawName = props.name ? String(props.name).trim() : '';
    if (!rawName || !Array.isArray(coords) || coords.length < 2) continue;
    if (props.osm_value === 'postcode' || /^\d{4,6}$/.test(rawName)) continue;
    const dist = haversineMeters(lat, lng, Number(coords[1]), Number(coords[0]));
    if (!Number.isFinite(dist) || dist > 1500) continue;
    candidates.push({
      name: rawName,
      street: props.street ? String(props.street).trim() : '',
      isPoi: LANDMARK_OSM_KEYS.has(props.osm_key),
      dist,
    });
  }
  candidates.sort((a, b) => (a.isPoi === b.isPoi ? a.dist - b.dist : a.isPoi ? -1 : 1));
  if (candidates.length > 0) {
    const best = candidates[0];
    const distLabel = best.dist < 10 ? 'nearby' : `~${Math.round(best.dist)} m`;
    return `${best.name} (${best.street ? `${best.street}, ` : ''}${distLabel})`;
  }
  const a = nominatimGeo?.address || {};
  const nomName = (nominatimGeo?.category && nominatimGeo.category !== 'highway' && nominatimGeo.name) || '';
  return nomName || a.amenity || a.building || a.tourism || a.shop || a.leisure || a.road || '';
}

function maskPublicComplaint(c) {
  let coords = c.location?.coordinates || [80.648, 16.5062];
  if (c.isResidentialPrivacyProtected) {
    // Coarsen the public point rather than leaking a reversible offset.
    coords = coords.map(v => Number(v.toFixed(3)));
  }
  const maskedImages = (c.images || []).map((img) => ({
    url: img.url,
    caption: img.caption || '',
    uploadedAt: img.uploadedAt,
    captureMethod: img.captureMethod || 'unknown',
    hasExifGeoTag: Boolean(img.hasExifGeoTag),
    geoTag: img.geoTag
      ? {
          lat: c.isResidentialPrivacyProtected ? Number(coords[1].toFixed(6)) : img.geoTag.lat,
          lng: c.isResidentialPrivacyProtected ? Number(coords[0].toFixed(6)) : img.geoTag.lng,
          accuracyMeters: img.geoTag.accuracyMeters ?? null,
          capturedAt: img.geoTag.capturedAt || img.uploadedAt || null,
        }
      : null,
  }));
  const submitLoc = c.submissionMetadata?.submitLocation;
  const rawPlace = c.submissionMetadata?.capturedPlace;
  const maskedCapturedPlace = rawPlace || c.wardName || c.city
    ? (c.isResidentialPrivacyProtected
        ? {
            address: '',
            area: '',
            nearestLandmark: '',
            wardName: c.wardName || rawPlace?.wardName || '',
            village: '',
            mandal: c.mandal || rawPlace?.mandal || '',
            city: c.city || rawPlace?.city || '',
            district: c.district || rawPlace?.district || '',
            state: c.state || rawPlace?.state || '',
            postcode: '',
            summary: `${[c.wardName, c.mandal || rawPlace?.mandal, c.city, c.district, c.state || rawPlace?.state].filter(Boolean).join(', ')} (Exact location masked)`,
            source: rawPlace?.source || '',
          }
        : {
            address: rawPlace?.address || c.address || '',
            area: rawPlace?.area || '',
            nearestLandmark: rawPlace?.nearestLandmark || '',
            wardName: rawPlace?.wardName || c.wardName || '',
            village: rawPlace?.village || c.village || '',
            mandal: rawPlace?.mandal || c.mandal || '',
            city: rawPlace?.city || c.city || '',
            district: rawPlace?.district || c.district || '',
            state: rawPlace?.state || c.state || '',
            postcode: rawPlace?.postcode || '',
            summary: rawPlace?.summary || buildPlaceSummary({
              address: c.address,
              nearestLandmark: rawPlace?.nearestLandmark,
              wardName: c.wardName,
              village: c.village || rawPlace?.village,
              mandal: c.mandal || rawPlace?.mandal,
              city: c.city,
              district: c.district,
              state: c.state || rawPlace?.state,
              lat: coords[1],
              lng: coords[0],
              accuracyMeters: submitLoc?.accuracyMeters,
            }),
            source: rawPlace?.source || '',
          })
    : null;
  const maskedSubmissionMeta = c.submissionMetadata
    ? {
        source: c.submissionMetadata.source,
        consentAccepted: Boolean(c.submissionMetadata.consentAccepted),
        submitLocation: submitLoc
          ? {
              lat: c.isResidentialPrivacyProtected ? Number(coords[1].toFixed(6)) : submitLoc.lat,
              lng: c.isResidentialPrivacyProtected ? Number(coords[0].toFixed(6)) : submitLoc.lng,
              accuracyMeters: submitLoc.accuracyMeters ?? null,
              capturedAt: submitLoc.capturedAt || null,
            }
          : null,
        capturedPlace: maskedCapturedPlace,
      }
    : null;

  return {
    _id: c._id,
    complaintId: c.complaintId,
    title: c.title,
    description: c.description,
    category: c.category,
    images: c.isResidentialPrivacyProtected ? [] : maskedImages,
    resolutionImages: c.isResidentialPrivacyProtected ? [] : (c.resolutionImages || []).map(({url, caption}) => ({url, caption})),
    submissionMetadata: maskedSubmissionMeta,
    isResidentialPrivacyProtected: Boolean(c.isResidentialPrivacyProtected),
    location: { type: 'Point', coordinates: coords },
    address: c.isResidentialPrivacyProtected ? `${c.wardName}, ${c.city} (Exact house masked)` : c.address,
    city: c.city,
    village: c.isResidentialPrivacyProtected ? '' : (c.village || ''),
    mandal: c.mandal || '',
    district: c.district,
    state: c.state || '',
    wardId: c.wardId || null,
    wardName: c.wardName,
    priority: c.priority,
    status: c.status,
    departmentId: c.departmentId,
    requiredWorkerType: c.requiredWorkerType || '',
    officerVerification: c.officerVerification
      ? {
          status: c.officerVerification.status,
          requiredWorkerType: c.officerVerification.requiredWorkerType || '',
          rejectionReason: c.officerVerification.rejectionReason || '',
          note: c.officerVerification.note || '',
          reviewedAt: c.officerVerification.reviewedAt || null,
        }
      : null,
    completionVerification: c.completionVerification
      ? {
          status: c.completionVerification.status,
          note: c.completionVerification.note || '',
          reworkCount: c.completionVerification.reworkCount || 0,
          verifiedAt: c.completionVerification.verifiedAt || null,
        }
      : null,
    aiConfidenceScore: c.aiConfidenceScore,
    imageVerification: null,
    validationResult: c.validationResult ? { status: c.validationResult.status } : null,
    mergedInto: c.mergedInto || null,
    mergedDuplicatesCount: Array.isArray(c.mergedDuplicates) ? c.mergedDuplicates.length : 0,
    supportCount: c.supportCount,
    stillExistsConfirmations: c.stillExistsConfirmations,
    citizenVerification: c.citizenVerification,
    resolutionDeadline: c.resolutionDeadline,
    resolvedAt: c.resolvedAt,
    resolutionVerification: null,
    escalated: c.escalated,
    escalationLevel: c.escalationLevel || 0,
    escalationLevelName: c.escalationLevelName || 'None',
    escalationHistory: c.escalationHistory || [],
    isDemoData: c.isDemoData,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

// Public configurable submission & validation thresholds
router.get('/config', async (_req, res, next) => {
  try {
    const cfg = await getValidationConfig();
    res.json({
      minPhotosPerComplaint: cfg.minPhotosPerComplaint,
      maxPhotosPerComplaint: cfg.maxPhotosPerComplaint,
      requireLiveCamera: cfg.requireLiveCamera,
      allowCameraInputFallback: cfg.allowCameraInputFallback,
      maxGpsAccuracyMeters: cfg.maxGpsAccuracyMeters,
      maxPhotoToSubmitDistanceMeters: cfg.maxPhotoToSubmitDistanceMeters,
      duplicateRadiusMeters: cfg.duplicateRadiusMeters,
      duplicateWindowDays: cfg.duplicateWindowDays,
    });
  } catch (err) {
    next(err);
  }
});

function parseGoogleGeocoding(geocodeData) {
  const result = geocodeData?.status === 'OK' ? geocodeData.results?.[0] : null;
  if (!result) return null;
  const byType = (type) =>
    result.address_components?.find((c) => Array.isArray(c.types) && c.types.includes(type))?.long_name || '';
  const mandal = byType('administrative_area_level_3');
  const locality = byType('locality');
  const sublocality = byType('sublocality_level_1') || byType('sublocality') || byType('neighborhood');
  const district = byType('administrative_area_level_2');
  const state = byType('administrative_area_level_1');
  const postcode = byType('postal_code');
  const route = byType('route');
  return {
    address: result.formatted_address || '',
    area: sublocality || route || '',
    village: (!locality && sublocality) ? sublocality : (mandal && locality ? locality : ''),
    mandal,
    city: locality || sublocality || '',
    district,
    state,
    postcode,
  };
}

function pickGoogleNearestLandmark(lat, lng, placesData) {
  const place = placesData?.places?.[0];
  const name = place?.displayName?.text ? String(place.displayName.text).trim() : '';
  if (!name) return '';
  const pLat = place?.location?.latitude;
  const pLng = place?.location?.longitude;
  if (Number.isFinite(pLat) && Number.isFinite(pLng)) {
    const dist = haversineMeters(lat, lng, pLat, pLng);
    const distLabel = dist < 10 ? 'nearby' : `~${Math.round(dist)} m`;
    return `${name} (${distLabel})`;
  }
  return name;
}

// Reverse geocode GPS coordinates to real street address, city, district, and matching ward
router.get('/reverse-geocode', async (req, res, next) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    }

    // 1. Check matching Ward in DB (polygon first, then nearest center <= 25km)
    const wards = await Ward.find({ isActive: true }).lean();
    let matchedInsidePolygon = false;
    let matchedWard = wards.find(
      (w) => w.boundary?.coordinates?.length > 0 && isPointInPolygon([lng, lat], w.boundary.coordinates)
    );
    if (matchedWard) matchedInsidePolygon = true;
    if (!matchedWard) {
      let bestDist = Infinity;
      for (const w of wards) {
        if (w.center?.coordinates?.length === 2) {
          const d = haversineMeters(lat, lng, w.center.coordinates[1], w.center.coordinates[0]);
          if (d <= 25000 && d < bestDist) {
            bestDist = d;
            matchedWard = w;
          }
        }
      }
    }

    // 2. Query Google Geocoding/Places (when GOOGLE_MAPS_API_KEY is set) + Nominatim/Photon fallback
    let address = '';
    let city = matchedWard?.city || '';
    let village = '';
    let mandal = '';
    let district = matchedWard?.district || '';
    let state = '';
    let postcode = '';
    let area = '';
    let nearestLandmark = '';
    let source = matchedWard ? 'ward_lookup' : 'coordinates';
    try {
      if (process.env.REVERSE_GEOCODE !== 'true') throw new Error('Address lookup disabled');
      const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim() || '';
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
      const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&limit=6`;

      const googleGeoPromise = googleKey
        ? fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&key=${encodeURIComponent(googleKey)}`, {
            signal: AbortSignal.timeout(4000),
          }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null);

      const googlePlacesPromise = googleKey
        ? fetch('https://places.googleapis.com/v1/places:searchNearby', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': googleKey,
              'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
            },
            body: JSON.stringify({
              maxResultCount: 3,
              rankPreference: 'DISTANCE',
              locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 500 } },
            }),
            signal: AbortSignal.timeout(4000),
          }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null);

      const [nomRes, photonRes, gGeoRes, gPlacesRes] = await Promise.allSettled([
        fetch(nomUrl, {
          headers: { 'User-Agent': 'CivicFix-App/1.0 (civic-grievance-platform)' },
          signal: AbortSignal.timeout(4000),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch(photonUrl, {
          headers: { 'User-Agent': 'CivicFix-App/1.0 (civic-grievance-platform)' },
          signal: AbortSignal.timeout(4000),
        }).then((r) => (r.ok ? r.json() : null)),
        googleGeoPromise,
        googlePlacesPromise,
      ]);

      const geo = nomRes.status === 'fulfilled' ? nomRes.value : null;
      const photon = photonRes.status === 'fulfilled' ? photonRes.value : null;
      const gGeo = gGeoRes.status === 'fulfilled' ? parseGoogleGeocoding(gGeoRes.value) : null;
      const gLandmark = gPlacesRes.status === 'fulfilled' ? pickGoogleNearestLandmark(lat, lng, gPlacesRes.value) : '';
      const firstPhoton = photon?.features?.[0]?.properties || {};

      if (geo) {
        const a = geo.address || {};
        address = geo.display_name || '';
        mandal = a.county || a.subdistrict || a.taluk || a.tehsil || firstPhoton.county || '';
        village = a.village || a.hamlet || (!a.city && !a.town && a.suburb && /mandal/i.test(mandal) ? a.suburb : '') || '';
        district = a.state_district || a.district || district || '';
        state = a.state || firstPhoton.state || '';
        postcode = a.postcode || firstPhoton.postcode || '';
        area = a.suburb || a.neighbourhood || a.residential || a.quarter || a.road || '';
        city = a.city || a.town || village || a.municipality || firstPhoton.city || city || '';
        if (address) source = 'nominatim';
      } else if (photon?.features?.length) {
        mandal = firstPhoton.county || '';
        village = firstPhoton.district || firstPhoton.locality || '';
        city = firstPhoton.city || village || city || '';
        state = firstPhoton.state || '';
        postcode = firstPhoton.postcode || '';
        area = firstPhoton.locality || firstPhoton.district || firstPhoton.street || '';
        source = 'photon';
      }

      if (gGeo) {
        address = gGeo.address || address;
        area = gGeo.area || area;
        village = gGeo.village || village;
        mandal = gGeo.mandal || mandal;
        city = gGeo.city || city;
        district = gGeo.district || district;
        state = gGeo.state || state;
        postcode = gGeo.postcode || postcode;
        source = 'google';
      }

      if (!matchedInsidePolygon && matchedWard && ((district && matchedWard.district && !district.toLowerCase().includes(String(matchedWard.district).toLowerCase())) || (village && (!city || city === village)))) {
        matchedWard = null;
      }

      nearestLandmark = gLandmark || pickNearestLandmark(lat, lng, photon?.features, geo);
      if (gLandmark && source === 'nominatim') source = 'nominatim+google_places';
    } catch {
      // Graceful fallback if offline or external lookup disabled/rate-limited
    }

    const resolvedWardName = matchedWard?.name || (village ? `${village} Grama/Ward` : area ? `${area} Ward` : 'Local Municipal Ward');
    const resolvedCity = city || village || 'Local Area';
    const resolvedDistrict = district || city || 'Local District';
    const fallbackAddress = address || [
      nearestLandmark ? `Near ${nearestLandmark}` : '',
      area,
      village,
      matchedWard?.name,
      mandal,
      city,
      district && district !== city ? district : '',
      state,
      `(${lat.toFixed(5)}, ${lng.toFixed(5)})`,
    ].filter(Boolean).join(', ');
    const placeDescription = buildPlaceSummary({
      address: fallbackAddress,
      area,
      nearestLandmark,
      wardName: resolvedWardName,
      village,
      mandal,
      city: resolvedCity,
      district: resolvedDistrict,
      state,
      lat,
      lng,
    });

    res.json({
      lat,
      lng,
      address: fallbackAddress,
      area,
      nearestLandmark,
      wardId: matchedWard?._id || null,
      wardName: resolvedWardName,
      village,
      mandal,
      city: resolvedCity,
      district: resolvedDistrict,
      state,
      postcode,
      matchedWard: matchedWard ? { _id: matchedWard._id, code: matchedWard.code, name: matchedWard.name } : null,
      placeDescription,
      source,
    });
  } catch (err) {
    next(err);
  }
});

// Pre-submission Smart Duplicate check (same category within radius & time window + text embeddings + image similarity)
router.post('/check-duplicates', optionalAuthenticate, async (req, res, next) => {
  try {
    const { title = '', description = '', category = '', lat, lng, attachmentIds = [] } = req.body;
    let perceptualHashes = [];
    let sha256Hashes = [];
    if (Array.isArray(attachmentIds) && attachmentIds.length > 0) {
      const atts = await Attachment.find({ _id: { $in: attachmentIds }, uploadedBy: req.user._id })
        .select('perceptualHash sha256Hash')
        .lean();
      perceptualHashes = atts.map((a) => a.perceptualHash).filter(Boolean);
      sha256Hashes = atts.map((a) => a.sha256Hash).filter(Boolean);
    }
    const smartDuplicates = await findSmartDuplicates({
      title,
      description,
      category,
      lat: lat !== undefined && lat !== '' ? Number(lat) : undefined,
      lng: lng !== undefined && lng !== '' ? Number(lng) : undefined,
      perceptualHashes,
      sha256Hashes,
    });
    res.json({ duplicates: smartDuplicates });
  } catch (err) {
    next(err);
  }
});

// Upvote/support an existing duplicate complaint and link user to receive status notifications
router.post('/:id/upvote-duplicate', authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const { comment = '' } = req.body;
    const result = await upvoteAndLinkDuplicate({
      complaintId: req.params.id,
      userId: req.user._id,
      comment,
    });
    if (!result) return res.status(404).json({ error: 'Parent complaint not found.' });
    res.json({
      complaint: maskPublicComplaint(result.complaint),
      alreadySupported: result.alreadySupported,
      message: result.alreadySupported
        ? `You are already subscribed to ${result.complaint.complaintId}.`
        : `Supported ${result.complaint.complaintId}! You will receive all future status updates.`,
    });
  } catch (err) {
    next(err);
  }
});

// Merge duplicate complaint under a parent complaint (officer or admin)
router.post('/:id/merge', authenticate, requireRole('officer', 'admin'), async (req, res, next) => {
  try {
    const { parentId } = req.body;
    if (!parentId) return res.status(400).json({ error: 'parentId is required.' });
    const merged = await mergeDuplicateComplaint({
      childId: req.params.id,
      parentId,
      actorUser: req.user,
    });
    if (!merged) return res.status(404).json({ error: 'Child or parent complaint not found.' });
    res.json({
      child: merged.child,
      parent: merged.parent,
      message: `Merged ${merged.child.complaintId} into ${merged.parent.complaintId}.`,
    });
  } catch (err) {
    next(err);
  }
});

// Public map & feed listing (strips private citizen identity/email/phone)
router.get('/public', async (req, res, next) => {
  try {
    const { category, status, priority, city, district, ward, search, limit = 100, page = 1 } = req.query;
    const filter = { 'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] } };
    if (category && category !== 'all') filter.category = String(category);
    if (status && status !== 'all') filter.status = String(status);
    if (priority && priority !== 'all') filter.priority = priority;
    if (city && city !== 'all') filter.city = city;
    if (district && district !== 'all') filter.district = district;
    if (ward && ward !== 'all') filter.wardName = String(ward).slice(0, 160);
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ complaintId: rx }, { title: rx }, { description: rx }, { address: rx, isResidentialPrivacyProtected: { $ne: true } }, { city: rx }];
    }

    const skip = (Math.max(1, Number(page)) - 1) * Math.min(200, Number(limit));
    const [items, total] = await Promise.all([
      Complaint.find(filter)
        .populate('departmentId', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Math.min(200, Number(limit)))
        .lean(),
      Complaint.countDocuments(filter),
    ]);

    res.json({
      complaints: items.map(maskPublicComplaint),
      total,
      page: Number(page),
      pages: Math.ceil(total / Math.min(200, Number(limit))),
    });
  } catch (err) {
    next(err);
  }
});

// Geospatial nearby search
router.get('/nearby', async (req, res, next) => {
  try {
    const lat = Number(req.query.lat ?? 16.5062);
    const lng = Number(req.query.lng ?? 80.648);
    const maxDistance = Math.min(25000, Number(req.query.radiusMeters ?? 5000));
    if (![lat, lng, maxDistance].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || maxDistance <= 0) {
      return res.status(400).json({ error: 'Choose a valid location and radius.' });
    }
    const { category, status, search } = req.query;
    const filter = {};
    if (category && category !== 'all') filter.category = String(category).slice(0, 120);
    if (status && status !== 'all') filter.status = String(status).slice(0, 60);
    if (search) {
      const rx = new RegExp(String(search).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ complaintId:rx }, { title:rx }, { description:rx }, { wardName:rx }, { city:rx },
        { address:rx, isResidentialPrivacyProtected:{ $ne:true } }];
    }
    const items = await Complaint.find({
      ...filter,
      'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] },
      location: {
        $near: {
          $geometry: { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: maxDistance,
        },
      },
    })
      .populate('departmentId', 'name code')
      .limit(40)
      .lean();

    res.json({ complaints: items.map(maskPublicComplaint) });
  } catch (err) {
    next(err);
  }
});

// Citizen's own complaints (strictly citizen role)
router.get('/my', authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const complaints = await Complaint.find({ citizenId: req.user._id })
      .populate('departmentId', 'name code')
      .populate('assignedWorkerId', 'name phone')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ complaints });
  } catch (err) {
    next(err);
  }
});

// Detailed complaint tracking by CFX code or ObjectId
router.get('/track/:identifier', optionalAuthenticate, async (req, res, next) => {
  try {
    const { identifier } = req.params;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(identifier);
    const query = isObjectId ? { _id: identifier } : { complaintId: identifier.toUpperCase() };

    const complaint = await Complaint.findOne(query)
      .populate('departmentId', 'name code slaHours contactPhone')
      .populate('assignedOfficerId', 'name role')
      .populate('assignedWorkerId', 'name role phone workerType')
      .populate('wardId', 'name code city district')
      .populate({
        path: 'statusHistory',
        options: { sort: { createdAt: 1 } },
      })
      .lean();

    const privileged = complaint && req.user && (
      String(complaint.citizenId) === String(req.user._id) ||
      req.user.role === 'admin' ||
      req.user.role === 'officer' ||
      (req.user.role === 'worker' && String(complaint.assignedWorkerId?._id) === String(req.user._id))
    );
    if (!complaint || (!privileged && !['AUTO_APPROVED','MANUALLY_APPROVED'].includes(complaint.validationResult?.status))) {
      return res.status(404).json({ error: 'Complaint not found. Please check the tracking ID.' });
    }

    const feedbacks = await Feedback.find({ complaintId: complaint._id, isModeratedApproved: true })
      .select('rating comment createdAt isVerifiedResolution')
      .lean();

    const qrDataUrl = await QRCode.toDataURL(
      `${process.env.CLIENT_URL || 'http://localhost:5173'}/track/${complaint.complaintId}`
    );

    const isOwnerOrStaff = privileged;
    const payload = isOwnerOrStaff ? complaint : maskPublicComplaint(complaint);
    const requestedLang =
      (req.query.lang && SUPPORTED_LANGUAGE_CODES.includes(String(req.query.lang)) && String(req.query.lang)) ||
      req.user?.preferredLanguage ||
      complaint.language ||
      'en';
    const localized = localizeComplaintView(
      {
        ...payload,
        statusHistory: privileged ? complaint.statusHistory : complaint.statusHistory.map(({ toStatus, fromStatus, createdAt }) => ({ toStatus, fromStatus, createdAt })),
        assignedOfficerName: complaint.assignedOfficerId?.name || null,
        assignedWorkerName: complaint.assignedWorkerId?.name || null,
      },
      requestedLang
    );
    res.json({
      complaint: localized,
      language: requestedLang,
      feedbacks,
      qrDataUrl,
      canVerify: Boolean(req.user && String(complaint.citizenId) === String(req.user._id)),
    });
  } catch (err) {
    next(err);
  }
});

// Upload complaint images (multipart) with live capture geo-tag metadata & EXIF embedding
router.post('/upload', submissionLimiter, authenticate, requireRole('citizen', 'worker', 'officer'), upload.array('images', 1), async (req, res, next) => {
  try {
    const purpose = req.user.role === 'citizen' ? 'complaint_evidence' : 'resolution_evidence';
    if (req.body.purpose && req.body.purpose !== purpose) return res.status(403).json({ error: 'Invalid photo purpose.' });
    const captureMetaList = await validateUpload(req, purpose);
    const skipGeoExif = purpose === 'resolution_evidence' || req.body.isResidentialPrivacyProtected === 'true';
    const saved = [];
    for (let i = 0; i < req.files.length; i += 1) {
      const file = req.files[i];
      const captureMeta = captureMetaList[i] || null;
      const { attachment: att, verification } = await storeUploadedImage(file, {
        userId: req.user._id,
        purpose,
        category: req.body.category || '',
        description: req.body.description || '',
        captureMeta,
        skipGeoExif,
      });
      saved.push({
        attachmentId: att._id,
        url: att.url,
        exifStripped: att.exifStripped,
        hasExifGeoTag: att.hasExifGeoTag,
        geoTag: att.geoTag,
        captureMethod: att.captureMethod,
        deviceInfo: att.deviceInfo,
        storageProvider: att.storageProvider,
        verification,
      });
    }
    res.status(201).json({ images: saved });
  } catch (err) {
    next(err);
  }
});

// Submit a new complaint (strictly citizen role)
router.post('/', submissionLimiter, authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const cfg = await getValidationConfig();
    const {
      title,
      description,
      category,
      language = 'en',
      lat,
      lng,
      address,
      village = '',
      mandal = '',
      city = 'Local area',
      district = 'Local district',
      state = '',
      wardId = null,
      wardName = 'Unassigned',
      priority = 'Medium',

      aiAnalysisId = null,
      aiAdvisoryAccepted = true,

      submissionMetadata = null,
      voiceMetadata = null,
      isResidentialPrivacyProtected = false,

    } = req.body;

    if (![title, description, address].every(v => typeof v === 'string' && v.trim()) ||
        title.length > 200 || description.length > 3000 || address.length > 500 ||
        !COMPLAINT_CATEGORIES.includes(category) || typeof city !== 'string' || typeof district !== 'string' ||
        typeof wardName !== 'string' || typeof isResidentialPrivacyProtected !== 'boolean') {
      return res.status(400).json({ error: 'Check the title, description, category and address.' });
    }
    // A retry after a lost response must return the original citizen-owned receipt,
    // not consume evidence again or create another report.
    const retryAttachmentId = req.body.attachmentIds?.[0];
    if (Array.isArray(req.body.attachmentIds) && req.body.attachmentIds.length === 1 &&
        typeof retryAttachmentId === 'string' && /^[a-f0-9]{24}$/i.test(retryAttachmentId)) {
      const existing = await Complaint.findOne({
        citizenId: req.user._id,
        title: title.trim(),
        category,
        'images.attachmentId': retryAttachmentId,
      });
      if (existing) return res.status(200).json({
        complaint: existing,
        validationResult: existing.validationResult,
        fakeDetection: existing.fakeDetection,
        priorityAnalysis: existing.priorityAnalysis,
      });
    }
    const { att, image } = await resolveEvidence({ body: req.body, user: req.user, category });
    const uploadedAttachments = [att];
    const normalizedImages = [image];
    const parsedLat = submissionMetadata.submitLocation.lat;
    const parsedLng = submissionMetadata.submitLocation.lng;
    const safePriority = COMPLAINT_PRIORITIES.includes(priority) ? priority : 'Medium';

    // Resolve department
    let dept = null;
    if (!dept) {
      dept = await Department.findOne({ categories: category });
    }
    if (!dept) {
      dept = await Department.findOne({ code: 'GENERAL' });
    }

    // Resolve ward: explicit wardId -> GPS polygon match -> matching wardName/city
    let resolvedWard = wardId ? await Ward.findById(wardId) : null;
    if (!resolvedWard) {
      const allWards = await Ward.find({ isActive: true }).lean();
      resolvedWard =
        allWards.find(
          (w) => w.boundary?.coordinates?.length > 0 && isPointInPolygon([parsedLng, parsedLat], w.boundary.coordinates)
        ) || null;
    }
    if (!resolvedWard && wardName) {
      resolvedWard = await Ward.findOne({ name: new RegExp(`^${String(wardName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    }
    if (!resolvedWard) {
      resolvedWard = await Ward.findOne({ city: new RegExp(`^${String(city).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    }

    const resolutionDeadline = await computeSlaDeadline({
      category,
      priority: safePriority,
      departmentSlaHours: dept?.slaHours || 48,
    });

    const complaintId = await generateComplaintCode();

    const rawPlace = submissionMetadata?.capturedPlace || {};
    const resolvedCityName = resolvedWard?.city || city;
    const resolvedDistrictName = (district && district !== 'Local district' ? district : resolvedWard?.district) || resolvedWard?.district || district;
    const resolvedVillageName = String(rawPlace.village || village || '').trim().slice(0, 140);
    const resolvedMandalName = String(rawPlace.mandal || mandal || '').trim().slice(0, 140);
    const resolvedStateName = String(rawPlace.state || state || '').trim().slice(0, 120);
    const resolvedWardLabel = resolvedWard?.name || wardName;
    const cleanAddress = String(address).trim();
    const capturedPlace = {
      address: String(rawPlace.address || cleanAddress).trim().slice(0, 480),
      area: String(rawPlace.area || '').trim().slice(0, 160),
      nearestLandmark: String(rawPlace.nearestLandmark || '').trim().slice(0, 220),
      wardName: String(rawPlace.wardName || resolvedWardLabel).trim().slice(0, 160),
      village: resolvedVillageName,
      mandal: resolvedMandalName,
      city: String(rawPlace.city || resolvedCityName).trim().slice(0, 120),
      district: String(rawPlace.district || resolvedDistrictName).trim().slice(0, 120),
      state: resolvedStateName,
      postcode: String(rawPlace.postcode || '').trim().slice(0, 24),
      summary: String(rawPlace.summary || buildPlaceSummary({
        address: cleanAddress,
        area: rawPlace.area,
        nearestLandmark: rawPlace.nearestLandmark,
        wardName: resolvedWardLabel,
        village: resolvedVillageName,
        mandal: resolvedMandalName,
        city: resolvedCityName,
        district: resolvedDistrictName,
        state: resolvedStateName,
        lat: parsedLat,
        lng: parsedLng,
        accuracyMeters: submissionMetadata.submitLocation?.accuracyMeters,
      })).trim().slice(0, 600),
      source: String(rawPlace.source || 'live_gps').trim().slice(0, 40),
    };

    const finalSubmissionMetadata = {
      source: 'live_camera', consentAccepted: true, consentTimestamp: new Date(),
      submitLocation: { ...submissionMetadata.submitLocation, capturedAt: new Date(submissionMetadata.submitLocation.capturedAt) },
      captureLocations: [{ ...att.geoTag, photoIndex: 0, captureMethod: att.captureMethod }],
      capturedPlace,
      deviceInfo: { ...att.deviceInfo, userAgent: (req.get('user-agent') || '').slice(0, 300) }
    };

    // Smart Duplicate Detection (50m radius + 30d window + text embeddings + image similarity)
    const perceptualHashes = uploadedAttachments.map((a) => a.perceptualHash).filter(Boolean);
    const sha256Hashes = uploadedAttachments.map((a) => a.sha256Hash).filter(Boolean);
    const smartDuplicates = await findSmartDuplicates({
      title,
      description,
      category,
      lat: parsedLat,
      lng: parsedLng,
      perceptualHashes,
      sha256Hashes,
      configOverride: cfg,
    });
    const duplicates =
      smartDuplicates.length > 0
        ? smartDuplicates
        : await findPotentialDuplicates({
            title,
            description,
            category,
            lat: parsedLat,
            lng: parsedLng,
          });

    // AI Emergency Priority Detection (text + category + image analysis)
    const emergencyResult = await detectEmergencyPriority({
      title,
      description,
      category,
      attachments: uploadedAttachments,
    });
    const effectivePriority = emergencyResult.isEmergency ? 'Emergency' : safePriority;
    const effectiveDeadline = emergencyResult.isEmergency
      ? await computeSlaDeadline({
          category,
          priority: 'Emergency',
          departmentSlaHours: cfg.emergencySlaHours ?? 2,
        })
      : resolutionDeadline;

    // Compute complaint imageVerification from uploaded Attachment(s) if available
    let finalVerification;
    if (uploadedAttachments.length > 0) {
      const worst = uploadedAttachments.reduce(
        (min, a) => (a.authenticityScore < min.authenticityScore ? a : min),
        uploadedAttachments[0]
      );
      finalVerification = {
        authenticityScore: worst.authenticityScore,
        verificationStatus: worst.verificationStatus,
        aiGeneratedLikelihood: worst.aiGeneratedLikelihood,
        isDuplicateImage: Boolean(worst.isDuplicateImage),
        detectedSoftware: worst.detectedSoftware || '',
        signals: worst.verificationSignals || [],
        explanation:
          worst.verificationStatus === 'Authentic'
            ? `Image authenticity check passed (${Math.round(worst.authenticityScore * 100)}%).`
            : 'Photo flagged for manual review.',
        officerReviewStatus: 'Pending',
      };
    }

    const ipGeoHint =
      req.headers['x-geo-lat'] && req.headers['x-geo-lng']
        ? { lat: Number(req.headers['x-geo-lat']), lng: Number(req.headers['x-geo-lng']) }
        : null;

    const validationResult = await runComplaintValidationPipeline({
      complaintInput: {
        ...req.body,
        lat: parsedLat,
        lng: parsedLng,
        images: normalizedImages,
        submissionMetadata: finalSubmissionMetadata,
        imageVerification: finalVerification,

      },
      attachments: uploadedAttachments,
      ward: resolvedWard,
      user: req.user,
      clientIp: req.ip,
      ipGeoHint,
      configOverride: cfg,
    });

    if (validationResult.status === 'REJECTED') {
      await updateUserReputation(req.user._id, { delta: -5, incrementField: 'rejectedCount' });
      await recordAudit({
        actor: req.user,
        action: 'VALIDATION_PIPELINE_REJECTED',
        resourceType: 'Complaint',
        details: {
          trustScore: validationResult.trustScore,
          reasons: validationResult.reasons,
        },
        ipAddress: req.ip,
      });
      return res.status(400).json({
        error: validationResult.friendlyExplanation,
        validationResult,
      });
    }

    // Fake Complaint Detection (combines trustScore, repeated hashes, history, rate, spam/gibberish, location)
    const fakeDetection = await evaluateFakeComplaint({
      user: req.user,
      title,
      description,
      attachments: uploadedAttachments,
      validationResult,
      configOverride: cfg,
    });

    if (fakeDetection.isFlaggedFake && validationResult.status === 'AUTO_APPROVED') {
      validationResult.status = 'NEEDS_MANUAL_REVIEW';
      validationResult.reasons = [...new Set([...(validationResult.reasons || []), ...fakeDetection.reasons])];
      validationResult.friendlyExplanation = `Your complaint was saved and routed to a human reviewer due to automated quality checks (Fake Risk: ${Math.round(
        fakeDetection.fakeProbability * 100
      )}%). ${fakeDetection.reasons[0] || ''} You can appeal or clarify anytime.`;
    }

    const initialComplaintStatus =
      validationResult.status === 'NEEDS_MANUAL_REVIEW' ? 'Under Review' : 'Submitted';

    const safeLang = SUPPORTED_LANGUAGE_CODES.includes(language) ? language : 'en';
    let finalVoiceMeta = {
      hasVoiceRecording: Boolean(voiceMetadata?.hasVoiceRecording || voiceMetadata?.audioUrl),
      audioUrl: String(voiceMetadata?.audioUrl || '').slice(0, 300),
      audioMimeType: String(voiceMetadata?.audioMimeType || '').slice(0, 60),
      durationSeconds:
        voiceMetadata?.durationSeconds !== undefined && voiceMetadata?.durationSeconds !== null
          ? Number(voiceMetadata.durationSeconds)
          : null,
      originalLanguage: voiceMetadata?.originalLanguage || safeLang,
      originalText: String(voiceMetadata?.originalText || '').slice(0, 3000),
      translatedEnglishText: String(voiceMetadata?.translatedEnglishText || '').slice(0, 3000),
      translatedTitle: String(voiceMetadata?.translatedTitle || '').slice(0, 200),
      translationProvider: String(voiceMetadata?.translationProvider || ''),
    };

    if (safeLang !== 'en' && !finalVoiceMeta.translatedEnglishText) {
      const tr = await translateTextToEnglish({
        text: finalVoiceMeta.originalText || description,
        sourceLanguage: safeLang,
      });
      finalVoiceMeta.originalText = finalVoiceMeta.originalText || tr.originalText;
      finalVoiceMeta.translatedEnglishText = tr.translatedEnglishText;
      finalVoiceMeta.translationProvider = tr.provider;
    }

    if (req.user?._id && safeLang) {
      await User.findByIdAndUpdate(req.user._id, { preferredLanguage: safeLang }).catch(() => {});
    }

    const complaint = await Complaint.create({
      complaintId,
      citizenId: req.user._id,
      title: String(title).trim(),
      description: String(description).trim(),
      language: safeLang,
      voiceMetadata: finalVoiceMeta,
      category,
      images: normalizedImages,
      submissionMetadata: finalSubmissionMetadata,
      location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
      address: String(address).trim(),
      village: resolvedVillageName,
      mandal: resolvedMandalName,
      city: resolvedWard?.city || city,
      district: resolvedDistrictName,
      state: resolvedStateName,
      wardId: resolvedWard?._id || null,
      wardName: resolvedWard?.name || wardName,
      isResidentialPrivacyProtected: Boolean(isResidentialPrivacyProtected),
      priority: effectivePriority,
      priorityAnalysis: {
        aiSuggestedPriority: emergencyResult.priority,
        isEmergency: emergencyResult.isEmergency,
        reasoning: emergencyResult.reasoning,
        signals: emergencyResult.signals,
      },
      status: initialComplaintStatus,
      departmentId: dept?._id || null,
      aiConfidenceScore: att.imageQuality?.problemMatch?.confidence || 0,
      imageVerification: finalVerification,
      validationResult: {
        ...validationResult,
        appeal: { status: 'None', reason: '', submittedAt: null, evidenceUrls: [] },
      },
      fakeDetection: {
        fakeProbability: fakeDetection.fakeProbability,
        isFlaggedFake: fakeDetection.isFlaggedFake,
        reasons: fakeDetection.reasons,
        signals: fakeDetection.signals,
      },
      aiAnalysisId: aiAnalysisId || null,
      aiAdvisoryAccepted: Boolean(aiAdvisoryAccepted),
      isDuplicateFlagged: duplicates.length > 0 && duplicates[0].similarityScore >= 0.75,
      duplicateOf: duplicates.length > 0 && duplicates[0].similarityScore >= 0.75 ? duplicates[0].complaintObjectId : null,
      resolutionDeadline: effectiveDeadline,
      isDemoData: false,
    });

    await Attachment.updateOne({ _id: att._id, uploadedBy: req.user._id, complaintId: null }, { complaintId: complaint._id });
    await updateUserReputation(req.user._id, {
      delta: validationResult.status === 'AUTO_APPROVED' ? 1 : 0, incrementField: 'totalSubmitted'
    });

    const history = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: null,
      toStatus: initialComplaintStatus,
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note:
        validationResult.status === 'NEEDS_MANUAL_REVIEW'
          ? `Routed to Manual Verification Queue (Trust Score: ${validationResult.trustScore}/100).`
          : 'Complaint submitted and assigned tracking ID.',
    });
    complaint.statusHistory = [history._id];
    await complaint.save();

    if (aiAnalysisId) {
      await AIAnalysis.findOneAndUpdate({ _id: aiAnalysisId, requestedBy: req.user._id, complaintId: null }, {
        complaintId: complaint._id,
        userCorrectedCategory: category,
      });
    }

    // Notify citizen & responsible municipal officers immediately (dashboard + email)
    await notifyUser({
      userId: req.user._id,
      userEmail: req.user.email,
      title: `Complaint Registered (${complaint.complaintId})`,
      message: `Your ${complaint.category} report has been submitted and routed to ${dept?.name || 'Municipal Cell'}.`,
      type: 'complaint_submitted',
      complaintRef: complaint._id,
      complaintCode: complaint.complaintId,
      sendEmail: true,
    });

    if (emergencyResult.isEmergency) {
      await dispatchEmergencyAlerts({ complaint, department: dept });
    } else {
      // Single Municipal Officer mode: notify active officer(s) across all departments and wards
      const allOfficers = await User.find({ role: 'officer', isActive: true });
      const complaintWardStr = complaint.wardId ? String(complaint.wardId) : null;
      const wardDeptMatches = allOfficers.filter((o) => {
        const deptOk = !o.departmentId || !dept || String(o.departmentId) === String(dept._id);
        const wardOk = !o.wardId || !complaintWardStr || String(o.wardId) === complaintWardStr;
        return deptOk && wardOk;
      });
      const targetOfficers = wardDeptMatches.length ? wardDeptMatches : allOfficers;
      const [lng, lat] = complaint.location?.coordinates || [];
      const gpsText = lat != null && lng != null ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : 'N/A';

      for (const off of targetOfficers) {
        await notifyUser({
          userId: off._id,
          userEmail: off.email,
          title: `New ${complaint.priority} Complaint (${complaint.complaintId})`,
          message: `Category: ${complaint.category} | Ward: ${complaint.wardName || 'N/A'}, ${complaint.city} | GPS: ${gpsText}. ${complaint.title}`,
          type: 'complaint_submitted',
          complaintRef: complaint._id,
          complaintCode: complaint.complaintId,
          sendEmail: true,
        });
      }
    }

    broadcastComplaintEvent('complaint:created', {
      _id: complaint._id,
      complaintId: complaint.complaintId,
      status: complaint.status,
    });
    await recordAudit({
      actor: req.user,
      action: 'COMPLAINT_CREATED',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: {
        category,
        priority: effectivePriority,
        isEmergency: emergencyResult.isEmergency,
        fakeProbability: fakeDetection.fakeProbability,
        city: complaint.city,
        validationStatus: validationResult.status,
        trustScore: validationResult.trustScore,
      },
      ipAddress: req.ip,
    });

    await recordAudit({
      actor: req.user,
      action: 'VALIDATION_PIPELINE_DECISION',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: {
        trustScore: validationResult.trustScore,
        status: validationResult.status,
        reasons: validationResult.reasons,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      complaint,
      validationResult: complaint.validationResult,
      fakeDetection: complaint.fakeDetection,
      priorityAnalysis: complaint.priorityAnalysis,
      potentialDuplicates: duplicates,
    });
  } catch (err) {
    next(err);
  }
});

// Citizen appeal / resubmit clearer live evidence for flagged complaints
router.post('/:id/appeal', authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const { reason = '', attachmentIds = [], images = [] } = req.body;
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

    if (String(complaint.citizenId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the reporting citizen can appeal this complaint.' });
    }
    if (typeof reason !== 'string' || !reason.trim() || images?.length || attachmentIds?.length) {
      return res.status(400).json({ error: 'Send a written explanation. Only the original live photo is permitted.' });
    }
    if (!['NEEDS_MANUAL_REVIEW','MORE_INFO_REQUESTED','REJECTED'].includes(complaint.validationResult?.status)) {
      return res.status(409).json({ error: 'This report is not awaiting verification.' });
    }
    const addedUrls = [];
    const prevStatus = complaint.status;
    complaint.status = 'Under Review';
    complaint.validationResult = {
      ...(complaint.validationResult?.toObject?.() || complaint.validationResult || {}),
      status: 'NEEDS_MANUAL_REVIEW',
      appeal: {
        status: 'Pending',
        reason: String(reason).trim().slice(0, 1000),
        submittedAt: new Date(),
        evidenceUrls: addedUrls,
      },
    };

    const hist = await StatusHistory.create({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: 'Under Review',
      changedBy: req.user._id,
      changedByRole: req.user.role,
      changedByName: req.user.name,
      note: `Citizen submitted appeal for manual review: ${String(reason).trim() || 'Attached additional live photo evidence.'}`,
    });
    complaint.statusHistory.push(hist._id);
    await complaint.save();

    const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
    for (const adm of admins) {
      await notifyUser({
        userId: adm._id,
        title: `Verification Appeal (${complaint.complaintId})`,
        message: `Citizen appealed flagged validation for "${complaint.title}".`,
        type: 'system',
        complaintRef: complaint._id,
        complaintCode: complaint.complaintId,
      });
    }

    await recordAudit({
      actor: req.user,
      action: 'CITIZEN_APPEAL_SUBMITTED',
      resourceType: 'Complaint',
      resourceId: complaint.complaintId,
      details: { reason: String(reason).trim(), addedEvidenceCount: addedUrls.length },
      ipAddress: req.ip,
    });

    res.json({
      complaint,
      message: 'Your appeal has been submitted to the human verification queue.',
    });
  } catch (err) {
    next(err);
  }
});

// Citizen verifies resolution or reopens complaint (strictly citizen role)
router.post('/:id/verify', authenticate, requireRole('citizen'), async (req, res, next) => {
  try {
    const { action, rating = 5, comment = '' } = req.body;
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

    if (String(complaint.citizenId) !== String(req.user._id) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only the reporting citizen can verify or reopen this complaint.' });
    }

    if (!['AUTO_APPROVED','MANUALLY_APPROVED'].includes(complaint.validationResult?.status)) {
      return res.status(409).json({ error: 'Awaiting administrator review.' });
    }
    if (action === 'verify') {
      if (!['Resolved', 'Citizen Verified'].includes(complaint.status)) {
        return res.status(400).json({ error: 'Complaint must be Resolved before citizen verification.' });
      }
      const prevStatus = complaint.status;
      complaint.status = 'Citizen Verified';
      complaint.citizenVerification = {
        status: 'Verified',
        verifiedAt: new Date(),
        comment: String(comment).trim(),
        reopenedCount: complaint.citizenVerification?.reopenedCount || 0,
      };
      const hist = await StatusHistory.create({
        complaintId: complaint._id,
        fromStatus: prevStatus,
        toStatus: 'Citizen Verified',
        changedBy: req.user._id,
        changedByRole: req.user.role,
        changedByName: req.user.name,
        note: comment || 'Citizen verified that the issue has been resolved.',
      });
      complaint.statusHistory.push(hist._id);
      await complaint.save();

      await Feedback.create({
        complaintId: complaint._id,
        userId: req.user._id,
        rating: Math.min(5, Math.max(1, Number(rating) || 5)),
        comment: String(comment).trim(),
        isVerifiedResolution: true,
      });

      await updateUserReputation(complaint.citizenId, { delta: 2, incrementField: 'verifiedResolutionCount' });
      await notifyLinkedSupporters({
        complaint,
        title: `Resolution Verified (${complaint.complaintId})`,
        message: `Complaint ${complaint.complaintId} has been marked Citizen Verified.`,
        type: 'citizen_verified',
      });

      if (complaint.assignedOfficerId) {
        await notifyUser({
          userId: complaint.assignedOfficerId,
          title: `Resolution Verified (${complaint.complaintId})`,
          message: `Citizen verified resolution with ${rating}/5 rating.`,
          type: 'citizen_verified',
          complaintRef: complaint._id,
          complaintCode: complaint.complaintId,
        });
      }
      broadcastComplaintEvent('complaint:updated', maskPublicComplaint(complaint));
      return res.json({ complaint, message: 'Thank you! Resolution verified.' });
    }

    if (action === 'reopen') {
      const prevStatus = complaint.status;
      complaint.status = 'Reopened';
      complaint.citizenVerification = {
        status: 'Disputed',
        verifiedAt: new Date(),
        comment: String(comment).trim(),
        reopenedCount: (complaint.citizenVerification?.reopenedCount || 0) + 1,
      };
      const hist = await StatusHistory.create({
        complaintId: complaint._id,
        fromStatus: prevStatus,
        toStatus: 'Reopened',
        changedBy: req.user._id,
        changedByRole: req.user.role,
        changedByName: req.user.name,
        note: comment || 'Citizen reported issue still persists and reopened the complaint.',
      });
      complaint.statusHistory.push(hist._id);
      await complaint.save();

      if (complaint.assignedOfficerId) {
        await notifyUser({
          userId: complaint.assignedOfficerId,
          title: `Complaint Reopened (${complaint.complaintId})`,
          message: `Citizen disputed resolution: ${comment || 'Issue still exists.'}`,
          type: 'status_updated',
          complaintRef: complaint._id,
          complaintCode: complaint.complaintId,
        });
      }
      broadcastComplaintEvent('complaint:updated', maskPublicComplaint(complaint));
      return res.json({ complaint, message: 'Complaint reopened for municipal review.' });
    }

    return res.status(400).json({ error: 'Invalid verification action. Use "verify" or "reopen".' });
  } catch (err) {
    next(err);
  }
});

// Edit own complaint only while in Submitted status
router.put('/:id', authenticate, requireRole('citizen', 'admin'), async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found.' });

    if (req.user.role === 'citizen' && String(complaint.citizenId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only edit your own complaints.' });
    }
    if (req.user.role === 'citizen' && complaint.status !== 'Submitted') {
      return res.status(400).json({ error: 'Complaints can only be edited before review begins.' });
    }

    const { title, description, category, address } = req.body;
    if (title) complaint.title = String(title).trim();
    if (description) complaint.description = String(description).trim();
    if (category && COMPLAINT_CATEGORIES.includes(category)) complaint.category = category;
    if (address) complaint.address = String(address).trim();

    await complaint.save();
    res.json({ complaint });
  } catch (err) {
    next(err);
  }
});

export default router;

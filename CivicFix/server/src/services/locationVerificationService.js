import { Complaint } from '../models/index.js';

const EARTH_RADIUS_METERS = 6371000;

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_METERS * c).toFixed(2));
}

function isPointInRing(pointLngLat, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  const [px, py] = pointLngLat;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Ray-casting point-in-polygon for GeoJSON Polygon coordinates (supports holes).
 * @param {[number, number]} pointLngLat - [lng, lat]
 * @param {number[][][]} polygonCoordinates - [[[lng, lat], ...], ...]
 */
export function isPointInPolygon(pointLngLat, polygonCoordinates) {
  if (!Array.isArray(polygonCoordinates) || polygonCoordinates.length === 0) return false;
  const [outerRing, ...holes] = polygonCoordinates;
  if (!isPointInRing(pointLngLat, outerRing)) return false;
  for (const hole of holes) {
    if (isPointInRing(pointLngLat, hole)) return false;
  }
  return true;
}

function isPrivateOrLoopbackIp(ip = '') {
  const s = String(ip).trim();
  if (!s) return true;
  return (
    s === '127.0.0.1' ||
    s === '::1' ||
    s.startsWith('::ffff:127.') ||
    s.startsWith('10.') ||
    s.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(s)
  );
}

/**
 * Runs all Phase 2 location accuracy, boundary, and anti-spoofing checks.
 */
export async function verifyLocationSignals({
  submitLocation,
  captureLocations = [],
  ward = null,
  userId = null,
  clientIp = '',
  ipGeoHint = null,
  deviceInfo = {},
  config,
}) {
  const checks = [];
  const spoofingFlags = [];
  const maxAccuracy = config.maxGpsAccuracyMeters ?? 50;
  const maxPhotoDist = config.maxPhotoToSubmitDistanceMeters ?? 100;
  const maxSpeedKmh = config.maxTravelSpeedKmh ?? 250;
  const maxIpDistKm = config.maxIpToGpsDistanceKm ?? 500;

  const hasSubmitLoc =
    submitLocation &&
    Number.isFinite(Number(submitLocation.lat)) &&
    Number.isFinite(Number(submitLocation.lng));

  // 1. GPS Accuracy Verification
  const subAcc = submitLocation?.accuracyMeters;
  const captureAccs = captureLocations
    .map((c) => c?.accuracyMeters)
    .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));
  const worstAcc = Math.max(
    Number.isFinite(Number(subAcc)) ? Number(subAcc) : 0,
    ...(captureAccs.length ? captureAccs.map(Number) : [0])
  );

  if (subAcc === null || subAcc === undefined || !Number.isFinite(Number(subAcc))) {
    checks.push({
      name: 'gps_accuracy',
      passed: false,
      confidence: 0.5,
      severity: 'soft',
      details: 'GPS accuracy reading (meters) was not reported.',
    });
  } else if (worstAcc > maxAccuracy) {
    checks.push({
      name: 'gps_accuracy',
      passed: false,
      confidence: Number(Math.max(0.25, 1 - (worstAcc - maxAccuracy) / 200).toFixed(2)),
      severity: 'soft',
      details: `GPS accuracy (±${worstAcc}m) exceeds threshold of ${maxAccuracy}m.`,
    });
  } else {
    checks.push({
      name: 'gps_accuracy',
      passed: true,
      confidence: 0.95,
      severity: 'info',
      details: `GPS accuracy (±${worstAcc}m) is within ${maxAccuracy}m threshold.`,
    });
  }

  // 2. Photo Capture Location vs Submit Location Distance
  let maxPhotoToSubmitMeters = 0;
  if (hasSubmitLoc && captureLocations.length > 0) {
    const validCaps = captureLocations.filter(
      (c) => Number.isFinite(Number(c?.lat)) && Number.isFinite(Number(c?.lng))
    );
    if (validCaps.length > 0) {
      for (const cap of validCaps) {
        const dist = haversineMeters(cap.lat, cap.lng, submitLocation.lat, submitLocation.lng);
        if (dist > maxPhotoToSubmitMeters) maxPhotoToSubmitMeters = dist;
      }
      if (maxPhotoToSubmitMeters > maxPhotoDist) {
        checks.push({
          name: 'photo_submit_distance',
          passed: false,
          confidence: 0.85,
          severity: 'soft',
          details: `Photo location and submit location differ by ${Math.round(maxPhotoToSubmitMeters)}m (threshold ${maxPhotoDist}m).`,
        });
      } else {
        checks.push({
          name: 'photo_submit_distance',
          passed: true,
          confidence: 0.95,
          severity: 'info',
          details: `Photo and submit locations match within ${Math.round(maxPhotoToSubmitMeters)}m (limit ${maxPhotoDist}m).`,
        });
      }
    } else {
      checks.push({
        name: 'photo_submit_distance',
        passed: false,
        confidence: 0.6,
        severity: 'soft',
        details: 'Captured photo did not carry GPS coordinates to compare with submit location.',
      });
    }
  } else if (hasSubmitLoc) {
    checks.push({
      name: 'photo_submit_distance',
      passed: true,
      confidence: 0.65,
      severity: 'info',
      details: 'No separate capture-time GPS tags provided; using submit coordinates.',
    });
  }

  // 3. Ward / Jurisdiction Boundary Point-in-Polygon Check
  if (hasSubmitLoc && ward) {
    const ptLngLat = [Number(submitLocation.lng), Number(submitLocation.lat)];
    if (ward.boundary?.coordinates?.length > 0) {
      const inside = isPointInPolygon(ptLngLat, ward.boundary.coordinates);
      checks.push({
        name: 'ward_boundary',
        passed: inside,
        confidence: 0.92,
        severity: inside ? 'info' : 'soft',
        details: inside
          ? `Coordinates fall inside ${ward.name} (${ward.code}) jurisdiction polygon.`
          : `Coordinates fall outside ${ward.name} (${ward.code}) polygon boundary.`,
      });
    } else if (ward.center?.coordinates?.length === 2) {
      const distToWard = haversineMeters(
        submitLocation.lat,
        submitLocation.lng,
        ward.center.coordinates[1],
        ward.center.coordinates[0]
      );
      const radiusLimit = config.maxWardFallbackRadiusMeters ?? 12000;
      const within = distToWard <= radiusLimit;
      checks.push({
        name: 'ward_boundary',
        passed: within,
        confidence: 0.78,
        severity: within ? 'info' : 'soft',
        details: within
          ? `Coordinates are ${Math.round(distToWard)}m from ${ward.name} center (within ${radiusLimit}m fallback radius).`
          : `Coordinates are ${Math.round(distToWard)}m from ${ward.name} center (exceeds ${radiusLimit}m radius).`,
      });
    }
  } else {
    checks.push({
      name: 'ward_boundary',
      passed: false,
      confidence: 0.5,
      severity: 'soft',
      details: 'No ward polygon configured for selected area; boundary check skipped.',
    });
  }

  // 4. Spoofing Signals (mock indicators, impossible travel jump, IP vs GPS mismatch)
  if (hasSubmitLoc) {
    const latNum = Number(submitLocation.lat);
    const lngNum = Number(submitLocation.lng);

    if (submitLocation.isMockLocation === true) {
      spoofingFlags.push('Mock-location provider flag reported by client.');
    }
    if (Number.isFinite(Number(subAcc)) && Number(subAcc) === 0) {
      spoofingFlags.push('Suspicious exact 0m GPS accuracy (typical of mock GPS injection).');
    }
    if (Number.isInteger(latNum) && Number.isInteger(lngNum)) {
      spoofingFlags.push('Exact integer GPS coordinates detected (possible manual/mock input).');
    }
    if (/headless|webdriver|phantomjs|selenium|puppeteer/i.test(deviceInfo?.userAgent || '')) {
      spoofingFlags.push('Automated/headless browser signature detected in device metadata.');
    }

    // Impossible jump detection against user's previous complaint
    if (userId) {
      const lastComplaint = await Complaint.findOne({ citizenId: userId })
        .sort({ createdAt: -1 })
        .select('location createdAt complaintId')
        .lean();

      if (lastComplaint?.location?.coordinates?.length === 2 && lastComplaint.createdAt) {
        const [prevLng, prevLat] = lastComplaint.location.coordinates;
        const jumpMeters = haversineMeters(prevLat, prevLng, latNum, lngNum);
        const hoursElapsed = Math.max(1 / 3600, (Date.now() - new Date(lastComplaint.createdAt).getTime()) / 3600000);
        const speedKmh = (jumpMeters / 1000) / hoursElapsed;
        if (jumpMeters > 5000 && speedKmh > maxSpeedKmh) {
          spoofingFlags.push(
            `Impossible location jump (${(jumpMeters / 1000).toFixed(1)} km in ${(hoursElapsed * 60).toFixed(1)} min ≈ ${Math.round(speedKmh)} km/h vs ${lastComplaint.complaintId}).`
          );
        }
      }
    }

    // Optional IP geolocation vs GPS mismatch (if reverse-proxy geo headers provided)
    if (
      ipGeoHint &&
      Number.isFinite(Number(ipGeoHint.lat)) &&
      Number.isFinite(Number(ipGeoHint.lng)) &&
      !isPrivateOrLoopbackIp(clientIp)
    ) {
      const ipDistKm = haversineMeters(ipGeoHint.lat, ipGeoHint.lng, latNum, lngNum) / 1000;
      if (ipDistKm > maxIpDistKm) {
        spoofingFlags.push(
          `IP geolocation differs from GPS by ${Math.round(ipDistKm)} km (threshold ${maxIpDistKm} km).`
        );
      }
    }
  }

  checks.push({
    name: 'spoofing_signals',
    passed: spoofingFlags.length === 0,
    confidence: spoofingFlags.length > 0 ? 0.88 : 0.9,
    severity: 'soft',
    details:
      spoofingFlags.length > 0
        ? spoofingFlags.join(' ')
        : 'No GPS spoofing, impossible jump, or mock-location signals detected.',
  });

  return {
    checks,
    spoofingFlags,
    maxPhotoToSubmitMeters,
  };
}

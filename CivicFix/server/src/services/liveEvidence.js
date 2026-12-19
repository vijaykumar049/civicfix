import { randomBytes, createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { Attachment } from '../models/index.js';
import { COMPLAINT_CATEGORIES } from '../models/Complaint.js';
import { decodeImagePixels } from './imageQualityService.js';

const ticketSchema = new mongoose.Schema({
  _id: String, owner: mongoose.ObjectId, purpose: String, issuedAt: Date,
  expiresAt: { type: Date, expires: 0 }
});
const CaptureTicket = mongoose.model('CaptureTicket', ticketSchema);
const digest = value => createHash('sha256').update(value).digest('hex');
const captureLifetime = 10 * 60000;
const clockSkew = 30000;
function invalid(message, code = 'INVALID_EVIDENCE') {
  throw Object.assign(new Error(message), { statusCode: 400, code });
}
export async function startCapture(user, purpose) {
  const ticket = randomBytes(24).toString('hex');
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + captureLifetime);
  await CaptureTicket.create({ _id: digest(ticket), owner: user._id, purpose, issuedAt, expiresAt });
  return { ticket, expiresAt, serverTime: issuedAt };
}

export function checkLocation(location, age = 60000) {
  const { lat, lng, accuracyMeters, capturedAt } = location || {};
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
      !Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > 40075000) {
    invalid('Valid latitude, longitude and GPS accuracy are required.', 'GPS_REQUIRED');
  }
  const time = typeof capturedAt === 'string' || capturedAt instanceof Date ? new Date(capturedAt).getTime() : NaN;
  if (!Number.isFinite(time) || time < Date.now() - age || time > Date.now() + clockSkew) {
    invalid('The GPS reading expired. Get a new location and try again.', 'GPS_EXPIRED');
  }
  return time;
}

export async function validateUpload(req, purpose) {
  const file = req.files?.[0];
  if (req.files?.length !== 1 || file.mimetype !== 'image/jpeg' || file.buffer[0] !== 255 || file.buffer[1] !== 216) {
    invalid('Capture exactly one live JPEG photo.');
  }
  if (!COMPLAINT_CATEGORIES.includes(req.body.category)) invalid('Choose the problem category before capturing your photo.');
  let list;
  try { list = JSON.parse(req.body.captureMetadata); } catch { invalid('Camera metadata is required.'); }
  const meta = list?.[0];
  if (!Array.isArray(list) || list.length !== 1 || meta?.captureMethod !== 'getUserMedia' ||
      (meta.source && meta.source !== 'live_camera') || typeof meta.ticket !== 'string' || !/^[0-9a-f]{48}$/.test(meta.ticket)) {
    invalid('A fresh live camera session is required.', 'CAPTURE_EXPIRED');
  }
  const gpsTime = checkLocation(meta.geo, captureLifetime);
  const shutter = checkLocation({ ...meta.geo, capturedAt: meta.capturedAt }, captureLifetime);
  if (Math.abs(gpsTime - shutter) > 30000) invalid('Retake this photo with a fresh location.', 'CAPTURE_EXPIRED');
  const ticket = await CaptureTicket.findOneAndDelete({
    _id: digest(meta.ticket), owner: req.user._id, purpose, expiresAt: { $gt: new Date() },
    issuedAt: { $lte: new Date(Math.min(gpsTime, shutter) + clockSkew) }
  });
  if (!ticket) invalid('The camera session expired or was already used. Retake the photo.', 'CAPTURE_EXPIRED');
  const pixels = decodeImagePixels(file.buffer, file.mimetype);
  if (!pixels || Math.min(pixels.width, pixels.height) < 96) invalid('The photo could not be read. Retake it in the live camera.', 'BAD_PHOTO');
  return [meta];
}

export async function resolveEvidence({ body, user, purpose = 'complaint_evidence', category }) {
  const { attachmentIds, images } = body;
  if (!Array.isArray(attachmentIds) || attachmentIds.length !== 1 || typeof attachmentIds[0] !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(attachmentIds[0]) || !Array.isArray(images) || images.length !== 1 ||
      images[0]?.attachmentId !== attachmentIds[0] || (images[0]?.captureMethod && images[0].captureMethod !== 'getUserMedia') ||
      images[0]?.source === 'gallery') invalid('Exactly one live camera photo is required.');
  const att = await Attachment.findOne({ _id: attachmentIds[0], uploadedBy: user._id, purpose,
    complaintId: null, verifiedCategory: category, captureMethod: 'getUserMedia',
    createdAt: { $gt: new Date(Date.now() - captureLifetime) }
  }).lean();
  if (!att || (images[0].url && images[0].url !== att.url)) invalid('This photo is unavailable, has already been submitted, or belongs to a different category.', 'CAPTURE_EXPIRED');
  try {
    checkLocation(att.geoTag, captureLifetime + 60000);
  } catch (error) {
    if (error.code === 'GPS_EXPIRED') invalid('The live photo is too old. Retake it with current GPS enabled.', 'CAPTURE_EXPIRED');
    throw error;
  }
  if (purpose === 'complaint_evidence') {
    const metadata = body.submissionMetadata;
    if (body.isDemoModeRun || metadata?.source !== 'live_camera' || metadata?.consentAccepted !== true) {
      invalid('Live photo, current location and consent are required.');
    }
    const fix = metadata.submitLocation;
    const submitTime = checkLocation(fix);
    if (submitTime + clockSkew < new Date(att.geoTag.capturedAt).getTime()) invalid('Get a fresh submission location.', 'GPS_EXPIRED');
    if (Math.abs(body.lat - fix.lat) > 0.000001 || Math.abs(body.lng - fix.lng) > 0.000001 ||
      !Number.isFinite(body.lat) || !Number.isFinite(body.lng)) invalid('Report coordinates must match the live GPS reading.');
    if (att.privacyProtected !== (body.isResidentialPrivacyProtected === true)) invalid('Photo privacy settings changed. Please retake it.');
  }
  const { _id, url, createdAt, captureMethod, hasExifGeoTag, geoTag, deviceInfo } = att;
  const image = { attachmentId: _id, url, uploadedAt: createdAt, captureMethod, hasExifGeoTag, geoTag, deviceInfo, caption: category };
  return { att, image };
}

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Attachment } from '../models/index.js';
import { analyzeImageAuthenticity } from './imageVerificationService.js';
import { embedExifIntoJpeg } from './exifService.js';
import { UPLOADS_DIR } from '../config/paths.js';

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

/**
 * Strips EXIF / APPn metadata segments from JPEG buffers and non-critical text/exif chunks from PNG
 * so citizen GPS/device metadata inside photos is removed for privacy.
 */
export function stripImageMetadata(buffer, mimeType) {
  if (!buffer || buffer.length < 8) return { buffer, stripped: false };

  // JPEG: SOI (0xFF 0xD8), strip APP1..APP15 (0xFF 0xE1..0xEF) & COM (0xFF 0xFE)
  if (mimeType === 'image/jpeg' || (buffer[0] === 0xff && buffer[1] === 0xd8)) {
    const chunks = [buffer.subarray(0, 2)];
    let offset = 2;
    while (offset < buffer.length - 1) {
      if (buffer[offset] !== 0xff) {
        chunks.push(buffer.subarray(offset));
        break;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xda || marker === 0xd9) {
        // Start of Scan (SOS) or EOI: copy remainder intact
        chunks.push(buffer.subarray(offset));
        break;
      }
      if (offset + 3 >= buffer.length) break;
      const segLength = buffer.readUInt16BE(offset + 2);
      const isExifOrApp = marker >= 0xe1 && marker <= 0xef;
      const isComment = marker === 0xfe;
      if (!isExifOrApp && !isComment) {
        chunks.push(buffer.subarray(offset, offset + 2 + segLength));
      }
      offset += 2 + segLength;
    }
    return { buffer: Buffer.concat(chunks), stripped: true };
  }

  // PNG: 8-byte signature, keep critical chunks + sRGB/gAMA/pHYs, drop eXIf/tEXt/iTXt/zTXt
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (mimeType === 'image/png' || buffer.subarray(0, 8).equals(pngSig)) {
    const chunks = [buffer.subarray(0, 8)];
    let offset = 8;
    const dropTypes = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);
    while (offset + 8 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
      const totalLen = 12 + length;
      if (offset + totalLen > buffer.length) break;
      if (!dropTypes.has(type)) {
        chunks.push(buffer.subarray(offset, offset + totalLen));
      }
      offset += totalLen;
      if (type === 'IEND') break;
    }
    return { buffer: Buffer.concat(chunks), stripped: true };
  }

  return { buffer, stripped: false };
}

function sanitizeCaptureMeta(captureMeta) {
  if (!captureMeta || typeof captureMeta !== 'object') return null;
  const allowedMethods = ['getUserMedia', 'camera_input', 'legacy_upload', 'unknown'];
  const captureMethod = allowedMethods.includes(captureMeta.captureMethod)
    ? captureMeta.captureMethod
    : 'unknown';

  const geoRaw = captureMeta.geo || captureMeta;
  const lat = geoRaw?.lat !== undefined && geoRaw?.lat !== null ? Number(geoRaw.lat) : null;
  const lng = geoRaw?.lng !== undefined && geoRaw?.lng !== null ? Number(geoRaw.lng) : null;
  const accuracyMeters =
    geoRaw?.accuracyMeters !== undefined && geoRaw?.accuracyMeters !== null
      ? Number(geoRaw.accuracyMeters)
      : geoRaw?.accuracy !== undefined && geoRaw?.accuracy !== null
      ? Number(geoRaw.accuracy)
      : null;

  const capturedAtRaw = captureMeta.capturedAt || geoRaw?.capturedAt;
  const capturedAt = capturedAtRaw && !Number.isNaN(new Date(capturedAtRaw).getTime())
    ? new Date(capturedAtRaw)
    : null;

  const dev = captureMeta.deviceInfo && typeof captureMeta.deviceInfo === 'object' ? captureMeta.deviceInfo : {};
  const deviceInfo = {
    userAgent: String(dev.userAgent || '').slice(0, 300),
    platform: String(dev.platform || '').slice(0, 100),
    language: String(dev.language || '').slice(0, 32),
    screenResolution: String(dev.screenResolution || '').slice(0, 40),
  };

  return {
    captureMethod,
    geoTag: {
      lat: Number.isFinite(lat) ? Number(lat.toFixed(6)) : null,
      lng: Number.isFinite(lng) ? Number(lng.toFixed(6)) : null,
      accuracyMeters: Number.isFinite(accuracyMeters) ? Number(accuracyMeters.toFixed(2)) : null,
      capturedAt,
    },
    deviceInfo,
  };
}

export async function storeUploadedImage(
  file,
  {
    userId,
    purpose = 'complaint_evidence',
    complaintId = null,
    category = '',
    description = '',
    captureMeta = null,
    skipGeoExif = false,
  } = {}
) {
  const parsedMeta = sanitizeCaptureMeta(captureMeta);

  // Inspect raw metadata & hash before EXIF stripping for fake/AI-generated image detection
  const verification = await analyzeImageAuthenticity({
    buffer: file.buffer,
    mimeType: file.mimetype,
    filename: file.originalname || '',
    category,
    description,
    captureMethod: parsedMeta?.captureMethod || '',
  });

  const { buffer: strippedBuffer, stripped } = stripImageMetadata(file.buffer, file.mimetype);

  let finalBuffer = strippedBuffer;
  let hasExifGeoTag = false;
  if (
    !skipGeoExif &&
    Number.isFinite(parsedMeta?.geoTag?.lat) &&
    Number.isFinite(parsedMeta?.geoTag?.lng) &&
    (file.mimetype === 'image/jpeg' || (strippedBuffer[0] === 0xff && strippedBuffer[1] === 0xd8))
  ) {
    const exifResult = embedExifIntoJpeg(strippedBuffer, {
      lat: parsedMeta.geoTag.lat,
      lng: parsedMeta.geoTag.lng,
      accuracyMeters: parsedMeta.geoTag.accuracyMeters,
      capturedAt: parsedMeta.geoTag.capturedAt?.toISOString() || new Date().toISOString(),
      captureMethod: parsedMeta.captureMethod,
    });
    finalBuffer = exifResult.buffer;
    hasExifGeoTag = exifResult.embedded;
  }

  const ext = file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
  const randomName = `cfx-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

  let url = '';
  let publicId = '';
  let storageProvider = 'local';

  if (process.env.NODE_ENV === 'production') {
    // Keep authenticated evidence in the persistent database, never on an ephemeral host disk.
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'civicfixEvidence' });
    const stream = bucket.openUploadStream(randomName, { metadata: { mimeType: file.mimetype } });
    await new Promise((resolve, reject) => {
      stream.once('error', reject);
      stream.once('finish', resolve);
      stream.end(finalBuffer);
    });
    url = `/uploads/${randomName}`;
    publicId = String(stream.id);
    storageProvider = 'gridfs';
  } else if (isCloudinaryConfigured() && !skipGeoExif && !hasExifGeoTag) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    const uploaded = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'civicfix', resource_type: 'image' },
        (err, res) => (err ? reject(err) : resolve(res))
      );
      stream.end(finalBuffer);
    });
    url = uploaded.secure_url;
    publicId = uploaded.public_id;
    storageProvider = 'cloudinary';
  } else {
    const targetPath = path.join(UPLOADS_DIR, randomName);
    await fs.promises.writeFile(targetPath, finalBuffer);
    url = `/uploads/${randomName}`;
    publicId = randomName;
    storageProvider = 'local';
  }

  const attachment = await Attachment.create({
    complaintId,
    uploadedBy: userId,
    verifiedCategory: category,
    privacyProtected: Boolean(skipGeoExif),
    purpose,
    url,
    publicId,
    storageProvider,
    mimeType: file.mimetype,
    sizeBytes: finalBuffer.length,
    exifStripped: stripped,
    hasExifGeoTag,
    captureMethod: parsedMeta?.captureMethod || 'unknown',
    geoTag: parsedMeta?.geoTag || { lat: null, lng: null, accuracyMeters: null, capturedAt: null },
    deviceInfo: parsedMeta?.deviceInfo || {},
    sha256Hash: verification.sha256Hash,
    perceptualHash: verification.perceptualHash || '',
    imageQuality: verification.imageQuality || {},
    authenticityScore: verification.authenticityScore,
    verificationStatus: verification.verificationStatus,
    aiGeneratedLikelihood: verification.aiGeneratedLikelihood,
    detectedSoftware: verification.detectedSoftware || '',
    isDuplicateImage: Boolean(verification.isDuplicateImage),
    verificationSignals: verification.signals,
  });

  return { attachment, verification };
}

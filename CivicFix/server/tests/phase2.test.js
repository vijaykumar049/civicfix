import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PNG } from 'pngjs';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/models/index.js';
import { haversineMeters, isPointInPolygon } from '../src/services/locationVerificationService.js';
import {
  decodeImagePixels,
  computeDHashFromRgba,
  hammingDistanceHex,
  analyzeDecodedImagePixels,
} from '../src/services/imageQualityService.js';

let app;
let citizenToken;
let adminToken;

function makeRealPng({ width = 160, height = 160, pattern = 'sharp' } = {}) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      let r = 128;
      let g = 128;
      let b = 128;
      if (pattern === 'dark') {
        r = 5; g = 5; b = 5;
      } else if (pattern === 'blurry') {
        r = 120; g = 120; b = 120;
      } else if (pattern === 'sharp') {
        // Realistic smooth asphalt gradient + clear pothole crater + curb edge (>4KB, non-oscillating)
        const dist = Math.hypot(x - width / 2, y - height / 2);
        if (dist < width / 5) {
          r = 35; g = 35; b = 40;
        } else if (y < height * 0.22) {
          r = 180 + ((x >> 2) % 30); g = 195; b = 210;
        } else {
          const patch = ((Math.sin(x * 0.23) + Math.cos(y * 0.19)) * 28) | 0;
          r = Math.max(40, Math.min(220, 120 + patch + (x % 7)));
          g = Math.max(40, Math.min(220, 118 + patch + (y % 5)));
          b = Math.max(40, Math.min(220, 115 + patch));
        }
      } else if (pattern === 'sharp_alt') {
        const val = x < width / 2 ? 220 : 40;
        r = val; g = val; b = val;
      }
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

before(async () => {
  process.env.USE_MEMORY_DB = 'true';
  await connectDatabase();
  await seedDatabase();
  app = createApp();

  const [cit, adm] = await Promise.all([
    request(app).post('/api/auth/login/citizen').send({ email: 'citizen@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/admin').send({ email: 'admin@civicfix.demo', password: fixturePassword }),
  ]);
  citizenToken = cit.body.token;
  adminToken = adm.body.token;
});

after(async () => {
  await disconnectDatabase();
});

test('Location helpers: isPointInPolygon & haversineMeters work accurately', () => {
  const square = [
    [
      [80.6, 16.45],
      [80.7, 16.45],
      [80.7, 16.55],
      [80.6, 16.55],
      [80.6, 16.45],
    ],
  ];
  assert.equal(isPointInPolygon([80.65, 16.5], square), true);
  assert.equal(isPointInPolygon([80.8, 16.5], square), false);

  const dist = haversineMeters(16.5062, 80.648, 16.5072, 80.648);
  assert.ok(dist > 105 && dist < 120);
});

test('Image quality & perceptual hash (dHash) detect dark, blurry, and perceptually similar images', () => {
  const sharpPng = makeRealPng({ pattern: 'sharp' });
  const sharpAltPng = makeRealPng({ pattern: 'sharp_alt' });
  const darkPng = makeRealPng({ pattern: 'dark' });
  const blurryPng = makeRealPng({ pattern: 'blurry' });

  const dSharp = decodeImagePixels(sharpPng, 'image/png');
  const dAlt = decodeImagePixels(sharpAltPng, 'image/png');
  const dDark = decodeImagePixels(darkPng, 'image/png');
  const dBlurry = decodeImagePixels(blurryPng, 'image/png');

  const h1 = computeDHashFromRgba(dSharp);
  const h2 = computeDHashFromRgba(dAlt);
  assert.equal(h1.length, 16);
  assert.equal(hammingDistanceHex(h1, h1), 0);
  assert.ok(hammingDistanceHex(h1, h2) > 5);

  const mSharp = analyzeDecodedImagePixels(dSharp);
  const mDark = analyzeDecodedImagePixels(dDark);
  const mBlurry = analyzeDecodedImagePixels(dBlurry);

  assert.equal(mSharp.isDark, false);
  assert.equal(mSharp.isBlurry, false);
  assert.equal(mDark.isDark, true);
  assert.equal(mBlurry.isBlurry, true);
});

test('No model available routes even a clear photo to manual review', async () => {
  const sharpPng = makeRealPng({ pattern: 'sharp' });
  // Inside Ward 1 - Benz Circle & MG Road (center [80.6562, 16.4987])
  const lat = 16.499;
  const lng = 80.656;

  const up = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('category', 'Potholes')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, citizenToken),
          captureMethod: 'getUserMedia',
          deviceInfo: { userAgent: 'Mozilla/5.0 Mobile', platform: 'Android' },
          geo: { lat, lng, accuracyMeters: 12, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(sharpPng), 'pothole_live.jpg');

  assert.equal(up.status, 201);
  const img = up.body.images[0];

  const res = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Clean live pothole report',
      description: 'Large pothole near Benz Circle service road.',
      category: 'Potholes',
      lat,
      lng,
      address: 'Benz Circle, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: img.url, attachmentId: img.attachmentId }],
      attachmentIds: [img.attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 14, capturedAt: new Date().toISOString() },
      },
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.validationResult.status, 'NEEDS_MANUAL_REVIEW');
  assert.equal(res.body.validationResult.checks.find(c => c.name === 'problem_image_match').passed, false);
  assert.equal(res.body.complaint.status, 'Under Review');
});

test('A clear matching photo and accurate fix pass the advisory pipeline', async () => {
  const { runComplaintValidationPipeline } = await import('../src/services/validationPipelineService.js');
  const { Ward } = await import('../src/models/index.js');
  const fix = { lat: 16.499, lng: 80.656, accuracyMeters: 10, capturedAt: new Date() };
  const photo = { captureMethod: 'getUserMedia', geoTag: fix, authenticityScore: 0.9, verificationStatus: 'Authentic',
    imageQuality: { problemMatch: { matches: true, confidence: 0.9, provider: 'local_clip' } } };
  const result = await runComplaintValidationPipeline({ complaintInput: { images:[photo], category:'Potholes',
    submissionMetadata:{source:'live_camera',consentAccepted:true,submitLocation:fix} },
    ward: await Ward.findOne({code:'VJA-W01'}), attachments:[photo] });
  assert.equal(result.status, 'AUTO_APPROVED',JSON.stringify(result));
  assert.ok(result.trustScore >= 75);
});

test('Soft failures (accuracy >50m, >100m jump, out-of-ward, screen/dark) route to Manual Verification Queue & support Admin Review + Citizen Appeal', async () => {
  const darkScreenPng = makeRealPng({ pattern: 'dark' });
  const photoLat = 16.499;
  const photoLng = 80.656;
  // Submit location far away (> 10km -> out of ward & >100m from photo) and poor accuracy (120m)
  const submitLat = 16.65;
  const submitLng = 80.85;

  const up = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('category', 'Potholes')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, citizenToken),
          captureMethod: 'getUserMedia',
          geo: { lat: photoLat, lng: photoLng, accuracyMeters: 120, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(darkScreenPng), 'screenshot_monitor.jpg');

  assert.equal(up.status, 201);
  const img = up.body.images[0];

  const createRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Flagged road issue for manual review',
      description: 'Low-light photo with poor GPS accuracy.',
      category: 'Potholes',
      lat: submitLat,
      lng: submitLng,
      address: 'Outskirts, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: img.url, attachmentId: img.attachmentId }],
      attachmentIds: [img.attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat: submitLat, lng: submitLng, accuracyMeters: 120, capturedAt: new Date().toISOString() },
      },
    });

  assert.equal(createRes.status, 201);
  assert.equal(createRes.body.validationResult.status, 'NEEDS_MANUAL_REVIEW');
  assert.ok(createRes.body.validationResult.trustScore < 75);
  assert.equal(createRes.body.complaint.status, 'Under Review');
  assert.ok(createRes.body.validationResult.friendlyExplanation.length > 20);

  const compMongoId = createRes.body.complaint._id;
  const compCode = createRes.body.complaint.complaintId;

  // Appears in Admin Manual Verification Queue
  const queueRes = await request(app)
    .get('/api/admin/verification-queue?filter=pending')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(queueRes.status, 200);
  const foundInQueue = queueRes.body.queue.some((q) => String(q._id) === String(compMongoId));
  assert.equal(foundInQueue, true);

  // Admin requests more info
  const moreInfoRes = await request(app)
    .patch(`/api/admin/complaints/${compMongoId}/verification-decision`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'request_more_info', note: 'Please capture a brighter daytime photo outdoors.' });
  assert.equal(moreInfoRes.status, 200);
  assert.equal(moreInfoRes.body.complaint.validationResult.status, 'MORE_INFO_REQUESTED');

  // Citizen submits an appeal
  const appealRes = await request(app)
    .post(`/api/complaints/${compMongoId}/appeal`)
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({ reason: 'Captured near tall buildings causing GPS drift; issue is genuine.' });
  assert.equal(appealRes.status, 200);
  assert.equal(appealRes.body.complaint.validationResult.appeal.status, 'Pending');
  assert.equal(appealRes.body.complaint.validationResult.status, 'NEEDS_MANUAL_REVIEW');

  // Admin approves after appeal
  const approveRes = await request(app)
    .patch(`/api/admin/complaints/${compMongoId}/verification-decision`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ action: 'approve', note: 'Appeal accepted after visual inspection.' });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.body.complaint.validationResult.status, 'MANUALLY_APPROVED');
  assert.equal(approveRes.body.complaint.status, 'Submitted');

  // Audit logs recorded for pipeline, appeal, and admin decision
  const logs = await AuditLog.find({ resourceId: compCode }).lean();
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('VALIDATION_PIPELINE_DECISION'));
  assert.ok(actions.includes('CITIZEN_APPEAL_SUBMITTED'));
  assert.ok(actions.includes('ADMIN_VERIFICATION_DECISION'));
});

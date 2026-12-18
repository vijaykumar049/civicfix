import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PNG } from 'pngjs';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';
import { AuditLog, Complaint } from '../src/models/index.js';
import { computeSlaDeadline, runEscalationSweep } from '../src/services/escalationService.js';

let app;
let citizenToken;
let officerToken;
let workerToken;
let workerId;
let adminToken;

function makeScenePng(variant = 'before') {
  const png = new PNG({ width: 150, height: 150 });
  for (let y = 0; y < 150; y += 1) {
    for (let x = 0; x < 150; x += 1) {
      const idx = (y * 150 + x) * 4;
      let r = 120;
      let g = 120;
      let b = 120;
      if (variant === 'before') {
        const dist = Math.hypot(x - 75, y - 75);
        if (dist < 32) {
          r = 25; g = 25; b = 30;
        } else {
          const p = ((Math.sin(x * 0.2) + Math.cos(y * 0.2)) * 25) | 0;
          r = 120 + p; g = 115 + p; b = 110 + p;
        }
      } else {
        // Distinct smooth repaired asphalt + bright road lane stripe
        if (y > 68 && y < 82) {
          r = 240; g = 200; b = 40;
        } else {
          const p = ((Math.sin(x * 0.08) + Math.cos(y * 0.12)) * 12) | 0;
          r = 75 + p; g = 80 + p; b = 85 + p;
        }
      }
      png.data[idx] = Math.max(0, Math.min(255, r));
      png.data[idx + 1] = Math.max(0, Math.min(255, g));
      png.data[idx + 2] = Math.max(0, Math.min(255, b));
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

  const [cit, off, wrk, adm] = await Promise.all([
    request(app).post('/api/auth/login/citizen').send({ email: 'citizen@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/officer').send({ email: 'officer@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/worker').send({ email: 'worker@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/admin').send({ email: 'admin@civicfix.demo', password: fixturePassword }),
  ]);
  citizenToken = cit.body.token;
  officerToken = off.body.token;
  workerToken = wrk.body.token;
  workerId = wrk.body.user.id;
  adminToken = adm.body.token;
});

after(async () => {
  await disconnectDatabase();
});

test('Before & After Resolution Verification: fails & auto-reopens on distance mismatch or before-photo reuse, passes on valid live after photo', async () => {
  const lat = 16.4988;
  const lng = 80.6562;
  const beforePng = makeScenePng('before');
  const afterPng = makeScenePng('after');

  const upBefore = await request(app)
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
          geo: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(beforePng), 'before_pothole.jpg');
  assert.equal(upBefore.status, 201);

  const compRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Pothole requiring verified repair',
      description: 'Deep pothole near Benz Circle.',
      category: 'Potholes',
      lat,
      lng,
      address: 'Benz Circle, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: upBefore.body.images[0].url, attachmentId: upBefore.body.images[0].attachmentId }],
      attachmentIds: [upBefore.body.images[0].attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
      },
    });
  assert.equal(compRes.status, 201);
  const compId = compRes.body.complaint._id;
  const compCode = compRes.body.complaint.complaintId;

  await approve(app,adminToken,compId);
  await request(app)
    .patch(`/api/officer/complaints/${compId}/verify`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ decision: 'approve', requiredWorkerType: 'Road & Civil Crew' });
  const assignRes = await request(app)
    .post(`/api/officer/complaints/${compId}/assign`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ workerId, instructions: 'Repair pothole and upload live after photo.' });
  assert.equal(assignRes.status, 201);
  await request(app)
    .patch(`/api/worker/tasks/${compId}/acknowledge`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({});

  // 1. After photo taken 500m away -> fails location check & auto-reopens!
  const upFar = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${workerToken}`)
    .field('category','Potholes')
    .field('purpose', 'resolution_evidence')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, workerToken),
          captureMethod: 'getUserMedia',
          geo: { lat: lat + 0.005, lng, accuracyMeters: 12, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(afterPng), 'after_far.jpg');
  assert.equal(upFar.status, 201);

  const failFarRes = await request(app)
    .patch(`/api/worker/tasks/${compId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({
      status: 'Pending Verification',
      resolutionNotes: 'Attempted completion from wrong location.',
      resolutionImages: [{ url: upFar.body.images[0].url, attachmentId: upFar.body.images[0].attachmentId }],
      attachmentIds: [upFar.body.images[0].attachmentId],
    });
  assert.equal(failFarRes.status, 200);
  assert.equal(failFarRes.body.complaint.status, 'Reopened');
  assert.equal(failFarRes.body.complaint.resolutionVerification.status, 'FAILED');
  assert.equal(failFarRes.body.complaint.resolutionVerification.locationMatch, false);

  // 2. Re-uploading the exact BEFORE photo at the right location -> fails visual check & auto-reopens!
  const upReusedBefore = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${workerToken}`)
    .field('category','Potholes')
    .field('purpose', 'resolution_evidence')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, workerToken),
          captureMethod: 'getUserMedia',
          geo: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(beforePng), 'reused_before.jpg');
  assert.equal(upReusedBefore.status, 201);

  const failReuseRes = await request(app)
    .patch(`/api/worker/tasks/${compId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({
      status: 'Pending Verification',
      resolutionNotes: 'Reused old photo.',
      resolutionImages: [{ url: upReusedBefore.body.images[0].url, attachmentId: upReusedBefore.body.images[0].attachmentId }],
      attachmentIds: [upReusedBefore.body.images[0].attachmentId],
    });
  assert.equal(failReuseRes.status, 200);
  assert.equal(failReuseRes.body.complaint.status, 'Reopened');
  assert.equal(failReuseRes.body.complaint.resolutionVerification.visualFixed, false);

  // 3. Distinct live after photo within 100m -> passes verification & resolves!
  const upValid = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${workerToken}`)
    .field('category','Potholes')
    .field('purpose', 'resolution_evidence')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, workerToken),
          captureMethod: 'getUserMedia',
          geo: { lat: lat + 0.0001, lng, accuracyMeters: 8, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(afterPng), 'valid_after.jpg');
  assert.equal(upValid.status, 201);

  const passRes = await request(app)
    .patch(`/api/worker/tasks/${compId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({
      status: 'Pending Verification',
      resolutionNotes: 'Resurfaced asphalt smoothly.',
      resolutionImages: [{ url: upValid.body.images[0].url, attachmentId: upValid.body.images[0].attachmentId }],
      attachmentIds: [upValid.body.images[0].attachmentId],
    });
  assert.equal(passRes.status, 200);
  assert.equal(passRes.body.complaint.status, 'Pending Verification');
  assert.equal(passRes.body.complaint.resolutionVerification.status, 'VERIFIED');
  assert.equal(passRes.body.complaint.resolutionVerification.locationMatch, true);
  assert.equal(passRes.body.complaint.resolutionVerification.visualFixed, true);

  const offConfirmRes = await request(app)
    .patch(`/api/officer/complaints/${compId}/verify-completion`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ decision: 'resolve', note: 'Officer confirmed completion.' });
  assert.equal(offConfirmRes.status, 200);
  assert.equal(offConfirmRes.body.complaint.status, 'Resolved');

  const auditPassed = await AuditLog.findOne({ resourceId: compCode, action: 'COMPLETION_EVIDENCE_SUBMITTED' }).lean();
  assert.ok(auditPassed);
});

test('SLA matrix & multi-level automatic escalation progress from Officer -> Senior Officer -> Department Head -> Higher Authority', async () => {
  const now = new Date();
  const emDeadline = await computeSlaDeadline({ category: 'Water leakage', priority: 'Emergency', createdAt: now });
  const lowDeadline = await computeSlaDeadline({ category: 'Potholes', priority: 'Low', createdAt: now });

  const emHours = (emDeadline - now) / 3600000;
  const lowHours = (lowDeadline - now) / 3600000;
  assert.ok(emHours <= 2.5, `Emergency SLA expected <=2.5h, got ${emHours}h`);
  assert.ok(lowHours >= 72, `Low SLA expected >=72h, got ${lowHours}h`);

  // Create an overdue complaint
  const target = await Complaint.findOne({ status: { $nin: ['Resolved', 'Citizen Verified'] } });
  assert.ok(target);
  target.resolutionDeadline = new Date(Date.now() - 3600 * 1000);
  target.escalated = false;
  target.escalationLevel = 0;
  target.escalationLevelName = 'None';
  target.escalationHistory = [];
  target.nextEscalationAt = null;
  await target.save();

  // Level 1: Officer
  const sweep1 = await request(app)
    .post('/api/admin/escalate-overdue')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(sweep1.status, 200);
  assert.ok(sweep1.body.escalatedCount >= 1);

  let updated = await Complaint.findById(target._id);
  assert.equal(updated.escalationLevel, 1);
  assert.equal(updated.escalationLevelName, 'Officer');

  // Level 2 -> 3 -> 4 progression when nextEscalationAt elapses
  for (const expected of [
    { level: 2, name: 'Senior Officer' },
    { level: 3, name: 'Department Head' },
    { level: 4, name: 'Higher Authority' },
  ]) {
    updated.nextEscalationAt = new Date(Date.now() - 60000);
    await updated.save();
    await runEscalationSweep({ now: new Date() });
    updated = await Complaint.findById(target._id);
    assert.equal(updated.escalationLevel, expected.level);
    assert.equal(updated.escalationLevelName, expected.name);
  }

  assert.equal(updated.escalationHistory.length, 4);

  const histRes = await request(app)
    .get('/api/admin/escalation-history')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(histRes.status, 200);
  assert.ok(histRes.body.escalatedComplaints.some((c) => c.complaintId === updated.complaintId));
  assert.ok(histRes.body.slaMatrix.byPriority.Emergency <= 2);
});

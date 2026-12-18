import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PNG } from 'pngjs';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';
import { AuditLog, Notification, User } from '../src/models/index.js';
import { detectSpamOrGibberish } from '../src/services/fakeDetectionService.js';
import { computeTextEmbedding, cosineSimilarity } from '../src/services/duplicateService.js';

let app;
let citizenToken;
let citizen2Token;
let citizen2Id;
let officerToken;
let adminToken;

function makeSharpRoadPng(seed = 1) {
  const png = new PNG({ width: 140, height: 140 });
  for (let y = 0; y < 140; y += 1) {
    for (let x = 0; x < 140; x += 1) {
      const idx = (y * 140 + x) * 4;
      const dist = Math.hypot(x - 70, y - 70);
      let r = 120;
      let g = 118;
      let b = 115;
      if (dist < 28 + (seed % 5)) {
        r = 35; g = 35; b = 40;
      } else {
        const p = ((Math.sin(x * 0.21 + seed) + Math.cos(y * 0.17)) * 28) | 0;
        r = Math.max(40, Math.min(220, 120 + p));
        g = Math.max(40, Math.min(220, 118 + p));
        b = Math.max(40, Math.min(220, 115 + p));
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

  const [cit1, cit2, off, adm] = await Promise.all([
    request(app).post('/api/auth/login/citizen').send({ email: 'citizen@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/citizen').send({ email: 'sravani@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/officer').send({ email: 'officer@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/admin').send({ email: 'admin@civicfix.demo', password: fixturePassword }),
  ]);
  citizenToken = cit1.body.token;
  citizen2Token = cit2.body.token;
  citizen2Id = cit2.body.user.id;
  officerToken = off.body.token;
  adminToken = adm.body.token;
});

after(async () => {
  await disconnectDatabase();
});

test('Fake detection catches spam/gibberish and preserves valid multilingual inputs', () => {
  const spam1 = detectSpamOrGibberish('asdfasdfasdf', 'qwertyuiop aaaaaaaaaa');
  assert.equal(spam1.isSpamOrGibberish, true);

  const spam2 = detectSpamOrGibberish('Win prize', 'Click here http://scam.example.com buy now');
  assert.equal(spam2.isSpamOrGibberish, true);

  const cleanEn = detectSpamOrGibberish('Deep pothole on MG Road', 'Large waterlogged pothole causing two-wheeler skids near Benz Circle.');
  assert.equal(cleanEn.isSpamOrGibberish, false);

  const cleanTe = detectSpamOrGibberish('రోడ్డు గుంతలు', 'మా వీధిలో రోడ్డు గుంతలు ఉన్నాయి నీరు నిలిచిపోతోంది');
  assert.equal(cleanTe.isSpamOrGibberish, false);
});

test('Semantic text embeddings score similar complaints higher than unrelated ones', () => {
  const v1 = computeTextEmbedding('Deep crater pothole on MG Road causing traffic hazard');
  const v2 = computeTextEmbedding('Big pit and hole in road surface on MG Road');
  const v3 = computeTextEmbedding('Streetlight bulb fused and dark pole at night');

  const simRelated = cosineSimilarity(v1, v2);
  const simUnrelated = cosineSimilarity(v1, v3);
  assert.ok(simRelated > simUnrelated, `Expected ${simRelated} > ${simUnrelated}`);
  assert.ok(simRelated >= 0.35);
});

test('Smart duplicate check (50m radius), upvote-linking, merging, and supporter status notifications', async () => {
  const lat = 16.4988;
  const lng = 80.6563;
  const png1 = makeSharpRoadPng(1);

  const up1 = await request(app)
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
    .attach('images', cameraFrame(png1), 'pothole_main.jpg');
  assert.equal(up1.status, 201);

  const parentRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Huge pothole near Benz Circle bus bay',
      description: 'Deep pothole near Benz Circle bus bay slowing vehicles.',
      category: 'Potholes',
      lat,
      lng,
      address: 'Benz Circle Bus Bay, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: up1.body.images[0].url, attachmentId: up1.body.images[0].attachmentId }],
      attachmentIds: [up1.body.images[0].attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
      },
    });
  assert.equal(parentRes.status, 201);
  const parentId = parentRes.body.complaint._id;
  const parentCode = parentRes.body.complaint.complaintId;
  await approve(app,adminToken,parentId);

  // Check duplicates within 20 meters -> finds parent
  const dupCheckNear = await request(app)
    .post('/api/complaints/check-duplicates').set('Authorization', 'Bearer ' + citizenToken)
    .send({
      title: 'Deep pit pothole at Benz Circle bus bay',
      description: 'Crater pothole near Benz Circle bus bay slowing traffic.',
      category: 'Potholes',
      lat: lat + 0.00015, // ~16m away
      lng,
    });
  assert.equal(dupCheckNear.status, 200);
  assert.ok(dupCheckNear.body.duplicates.some((d) => d.complaintCode === parentCode));

  // Check duplicates 200 meters away -> excluded by 50m radius
  const dupCheckFar = await request(app)
    .post('/api/complaints/check-duplicates').set('Authorization', 'Bearer ' + citizenToken)
    .send({
      title: 'Deep pit pothole at Benz Circle bus bay',
      description: 'Crater pothole near Benz Circle bus bay slowing traffic.',
      category: 'Potholes',
      lat: lat + 0.0025, // ~275m away
      lng,
    });
  assert.equal(dupCheckFar.status, 200);
  assert.equal(dupCheckFar.body.duplicates.some((d) => d.complaintCode === parentCode), false);

  // Citizen 2 upvotes/links to existing parent complaint
  const upvoteRes = await request(app)
    .post(`/api/complaints/${parentId}/upvote-duplicate`)
    .set('Authorization', `Bearer ${citizen2Token}`)
    .send({ comment: 'Facing same pothole daily.' });
  assert.equal(upvoteRes.status, 200);
  assert.equal(upvoteRes.body.complaint.supportCount, 2);

  // Officer updates parent status -> Citizen 2 (linked supporter) receives notification too!
  const revRes = await request(app)
    .patch(`/api/officer/complaints/${parentId}/review`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ status: 'In Progress', note: 'Crew dispatched to Benz Circle.' });
  assert.equal(revRes.status, 200);

  const supNotifs = await Notification.find({ userId: citizen2Id, complaintCode: parentCode }).lean();
  assert.ok(supNotifs.length >= 1);
});

test('AI Emergency Priority Detection skips queue, triggers instant alerts, and supports officer override', async () => {
  const lat = 16.4991;
  const lng = 80.6561;
  const png = makeSharpRoadPng(9);

  const up = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('category', 'Damaged roads')
    .field(
      'captureMetadata',
      JSON.stringify([
        {
          capturedAt: new Date().toISOString(),
          ticket: await ticket(app, citizenToken),
          captureMethod: 'getUserMedia',
          geo: { lat, lng, accuracyMeters: 12, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(png), 'emergency_hazard.jpg');
  assert.equal(up.status, 201);

  const res = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Live wire sparking over open manhole near school gate',
      description: 'High voltage live wire fell onto flooded road with open manhole.',
      category: 'Damaged roads',
      priority: 'Medium', // citizen left default, AI should upgrade to Emergency
      lat,
      lng,
      address: 'Benz Circle School Road, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: up.body.images[0].url, attachmentId: up.body.images[0].attachmentId }],
      attachmentIds: [up.body.images[0].attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 12, capturedAt: new Date().toISOString() },
      },
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.complaint.priority, 'Emergency');
  assert.equal(res.body.priorityAnalysis.isEmergency, true);
  assert.ok(res.body.priorityAnalysis.reasoning.includes('EMERGENCY'));

  const emId = res.body.complaint._id;
  const emCode = res.body.complaint.complaintId;

  // Emergency alert audit log recorded
  const emLogs = await AuditLog.find({ resourceId: emCode, action: 'EMERGENCY_ALERT_DISPATCHED' }).lean();
  assert.equal(emLogs.length, 1);

  // Emergency complaint skips to top of officer overview queue
  const ovRes = await request(app)
    .get('/api/officer/overview')
    .set('Authorization', `Bearer ${officerToken}`);
  assert.equal(ovRes.status, 200);
  assert.equal(ovRes.body.complaints[0].priority, 'Emergency');

  await approve(app,adminToken,emId);
  // Officer overrides priority with reason
  const overrideRes = await request(app)
    .patch(`/api/officer/complaints/${emId}/review`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ priority: 'High', overrideReason: 'Power supply isolated; remaining road patch is High priority.' });
  assert.equal(overrideRes.status, 200);
  assert.equal(overrideRes.body.complaint.priority, 'High');
  assert.match(overrideRes.body.complaint.priorityAnalysis.overrideReason, /Power supply isolated/);

  const ovLog = await AuditLog.findOne({ resourceId: emCode, action: 'OFFICER_PRIORITY_OVERRIDE' }).lean();
  assert.ok(ovLog);
});

test('Spam/gibberish submission flags fakeDetection, routes to manual review, and adjusts reputation without banning', async () => {
  const lat = 16.4992;
  const lng = 80.6562;
  const png = makeSharpRoadPng(15);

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
          geo: { lat, lng, accuracyMeters: 15, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(png), 'spam_check.jpg');
  assert.equal(up.status, 201);

  const res = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'asdfasdfasdf aaaaaaa',
      description: 'qwertyuiop click here http://spam-promo.example.com buy now',
      category: 'Potholes',
      lat,
      lng,
      address: 'MG Road, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: up.body.images[0].url, attachmentId: up.body.images[0].attachmentId }],
      attachmentIds: [up.body.images[0].attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 15, capturedAt: new Date().toISOString() },
      },
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.fakeDetection.isFlaggedFake, true);
  assert.equal(res.body.validationResult.status, 'NEEDS_MANUAL_REVIEW');
  assert.equal(res.body.complaint.status, 'Under Review');

  // Verify user is NOT banned (isActive remains true)
  const citizen = await User.findOne({ email: 'citizen@civicfix.demo' }).lean();
  assert.equal(citizen.isActive, true);
});

import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import test, { before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import nodemailer from 'nodemailer';
import { OAuth2Client } from 'google-auth-library';
import { sendGoogleLoginEmail } from '../src/services/emailService.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';

let app;
let citizenToken;
let officerToken;
let workerToken;
let adminToken;
let workerId;
let createdComplaintMongoId;
let createdComplaintCode;

before(async () => {
  process.env.USE_MEMORY_DB = 'true';
  await connectDatabase();
  await seedDatabase();
  app = createApp();
});

after(async () => {
  await disconnectDatabase();
});

test('GET /api/health returns ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('Public registration creates citizen role only even if role=admin is passed', async () => {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Test Citizen',
    email: 'newcitizen@example.com',
    password: 'Password123',
    role: 'admin',
    city: 'Vijayawada',
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'citizen');
  assert.ok(res.body.token);
});

test('Logs in via separate role portals and blocks cross-role portal access', async () => {
  // Cross-role login attempts must be rejected (403)
  const cross1 = await request(app)
    .post('/api/auth/login/officer')
    .send({ email: 'citizen@civicfix.demo', password: fixturePassword });
  assert.equal(cross1.status, 403);

  const cross2 = await request(app)
    .post('/api/auth/login/admin')
    .send({ email: 'worker@civicfix.demo', password: fixturePassword });
  assert.equal(cross2.status, 403);

  // Correct dedicated role logins succeed
  const [cit, off, wrk, adm] = await Promise.all([
    request(app).post('/api/auth/login/citizen').send({ email: 'citizen@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/officer').send({ email: 'officer@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/worker').send({ email: 'worker@civicfix.demo', password: fixturePassword }),
    request(app).post('/api/auth/login/admin').send({ email: 'admin@civicfix.demo', password: fixturePassword }),
  ]);

  assert.equal(cit.status, 200);
  assert.equal(off.status, 200);
  assert.equal(wrk.status, 200);
  assert.equal(adm.status, 200);

  citizenToken = cit.body.token;
  officerToken = off.body.token;
  workerToken = wrk.body.token;
  workerId = wrk.body.user.id;
  adminToken = adm.body.token;
});

test('Area updates contain published reports only, with correct counts, timestamps and no private fields', async () => {
  const get = (path, query) => request(app).get('/api/complaints/' + path)
    .set('Authorization', 'Bearer ' + citizenToken).query(query || {});
  await request(app).get('/api/complaints/areas').expect(401);
  await request(app).get('/api/complaints/area-updates?city=Vijayawada').expect(401);
  const directory = await get('areas').expect(200);
  const city = 'Vijayawada';
  const wards = directory.body.areas.find(area => area.city === city).wards;
  assert.ok(wards.length > 1);
  await get('area-updates', { ward:wards[0] }).expect(400);
  await get('area-updates', { city, since:'not-a-date' }).expect(400);
  const { body: first } = await get('area-updates', { city, since:'2001-01-01T00:00:00.000Z' }).expect(200);
  const visible = await get('public', { city }).expect(200);
  assert.ok(first.total > 0);
  assert.equal(first.total, visible.body.total);
  assert.equal(first.changed, first.total);
  assert.equal(first.active + first.resolved, first.total);
  assert.ok(first.recent.length > 0 && first.recent.length <= 5);
  for (const entry of first.recent) {
    const fields = ['title', 'status', 'wardName', 'complaintId', 'category', 'updatedAt', 'isDemoData'];
    assert.ok(Object.keys(entry).every(field => fields.includes(field)));
    assert.ok(visible.body.complaints.some(c => c.complaintId === entry.complaintId));
  }
  const ward = first.recent[0].wardName;
  assert.ok(wards.includes(ward));
  const subset = await get('area-updates', { city, ward, since:first.asOf }).expect(200);
  assert.equal(subset.body.changed, 0);
  assert.ok(subset.body.recent.every(item => item.wardName === ward));
  const empty = await get('area-updates', { city, ward:'No active ward' }).expect(200);
  assert.equal(empty.body.total, 0);
  assert.deepEqual(empty.body.recent, []);
});

test('Nearby results respect the selected radius and filters before pagination', async () => {
  const nearby = query => request(app).get('/api/complaints/nearby')
    .set('Authorization', 'Bearer ' + citizenToken).query(query);
  await nearby({ lat:99, lng:80, radiusMeters:500 }).expect(400);
  await nearby({ lat:16, lng:80, radiusMeters:0 }).expect(400);
  const location = { lat:16.4987, lng:80.6562, radiusMeters:500 };
  const { body } = await nearby(location).expect(200);
  assert.ok(body.complaints.length);
  const match = body.complaints[0];
  const single = await nearby({ ...location, status:match.status, category:match.category, search:match.complaintId }).expect(200);
  assert.deepEqual(single.body.complaints.map(item => item.complaintId), [match.complaintId]);
  const empty = await nearby({ ...location, search:'absent test phrase' }).expect(200);
  assert.deepEqual(empty.body.complaints, []);
});

test('Maps config requires auth and only exposes an explicitly configured browser key', async () => {
  const previousKey = process.env.GOOGLE_MAPS_API_KEY;
  const previousBrowserKey = process.env.GOOGLE_MAPS_BROWSER_API_KEY;
  try {
    delete process.env.GOOGLE_MAPS_BROWSER_API_KEY;
    process.env.GOOGLE_MAPS_API_KEY = 'test-google-maps-key';
    const unauth = await request(app).get('/api/public/maps-config');
    assert.equal(unauth.status, 401);

    const res = await request(app).get('/api/public/maps-config').set('Authorization', 'Bearer ' + citizenToken);
    assert.equal(res.status, 200);
    assert.equal(res.body.provider, 'openstreetmap');
    assert.equal(res.body.apiKey, '');

    process.env.GOOGLE_MAPS_BROWSER_API_KEY = 'browser-restricted-key';
    const browserKeyRes = await request(app).get('/api/public/maps-config').set('Authorization', 'Bearer ' + citizenToken);
    assert.equal(browserKeyRes.body.provider, 'google');
    assert.equal(browserKeyRes.body.apiKey, 'browser-restricted-key');

    delete process.env.GOOGLE_MAPS_API_KEY;
    delete process.env.GOOGLE_MAPS_BROWSER_API_KEY;
    const missingRes = await request(app).get('/api/public/maps-config').set('Authorization', 'Bearer ' + citizenToken);
    assert.equal(missingRes.body.provider, 'openstreetmap');
    assert.equal(missingRes.body.apiKey, '');
  } finally {
    if (previousKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previousKey;
    if (previousBrowserKey === undefined) delete process.env.GOOGLE_MAPS_BROWSER_API_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_API_KEY = previousBrowserKey;
  }
});

test('Google Sign-In works for citizens only, sends IST confirmation email, and blocks staff/admin roles', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  const prevResendKey = process.env.RESEND_API_KEY;
  const prevSmtpHost = process.env.SMTP_HOST;
  const prevSmtpUser = process.env.SMTP_USER;
  const prevSmtpPass = process.env.SMTP_PASS;
  process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  const sentEmails = [];
  let mockPayload = null;
  const verifyStub = mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken }) => {
    if (idToken === 'invalid-token') throw new Error('Invalid token');
    return { getPayload: () => mockPayload };
  });
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (String(url) === 'https://api.resend.com/emails') {
      sentEmails.push({ provider: 'resend', payload: JSON.parse(opts.body) });
      return new Response(JSON.stringify({ id: 'resend-msg-1' }), { status: 200 });
    }
    return origFetch(url, opts);
  };
  const mailStub = mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (mail) => {
      sentEmails.push({ provider: 'nodemailer', payload: mail });
      return { messageId: 'smtp-msg-1' };
    },
  }));
  try {
    const cfg = await request(app).get('/api/auth/google-config');
    assert.equal(cfg.status, 200);
    assert.equal(cfg.body.enabled, true);
    assert.equal(cfg.body.clientId, 'test-client-id.apps.googleusercontent.com');

    const bad = await request(app).post('/api/auth/google').send({ credential: 'invalid-token' });
    assert.equal(bad.status, 401);

    // 1. New Citizen via Google triggers Nodemailer confirmation email with IST date/time
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'alerts@civicfix.dev';
    process.env.SMTP_PASS = 'app-password';
    delete process.env.RESEND_API_KEY;
    mockPayload = {
      sub: 'google-sub-citizen-1',
      email: 'google.citizen@gmail.com',
      email_verified: true,
      name: 'Google Citizen',
      picture: 'https://example.com/avatar.png',
    };
    const created = await request(app).post('/api/auth/google').send({ credential: 'valid-google-jwt' });
    assert.equal(created.status, 201);
    assert.equal(created.body.user.role, 'citizen');
    assert.equal(created.body.user.authProvider, 'google');
    assert.equal(created.body.emailNotification?.sent, true);
    assert.equal(created.body.emailNotification?.provider, 'nodemailer');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].payload.to, 'google.citizen@gmail.com');
    assert.equal(sentEmails[0].payload.subject, 'Welcome to CivicFix!');
    assert.match(sentEmails[0].payload.text, /You have successfully logged in to CivicFix\./);
    assert.match(sentEmails[0].payload.text, /Google Citizen/);
    assert.match(sentEmails[0].payload.text, /IST/);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${created.body.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'google.citizen@gmail.com');

    // 2. Returning Citizen via Resend API triggers confirmation email
    delete process.env.SMTP_HOST;
    process.env.RESEND_API_KEY = 're_test_key';
    const again = await request(app).post('/api/auth/google').send({ credential: 'valid-google-jwt' });
    assert.equal(again.status, 200);
    assert.equal(again.body.user.role, 'citizen');
    assert.equal(again.body.emailNotification?.sent, true);
    assert.equal(again.body.emailNotification?.provider, 'resend');
    assert.equal(sentEmails.length, 2);
    assert.equal(sentEmails[1].payload.to[0], 'google.citizen@gmail.com');
    assert.equal(sentEmails[1].payload.subject, 'Welcome back to CivicFix!');
    mockPayload.sub = 'different-subject';
    await request(app).post('/api/auth/google').send({ credential: 'valid-google-jwt' }).expect(401);
    assert.match(sentEmails[1].payload.html, /You have successfully logged in to CivicFix\./);

    // 3. Non-citizen roles are blocked and never sent Google login emails
    for (const staffEmail of ['officer@civicfix.demo', 'worker@civicfix.demo', 'admin@civicfix.demo']) {
      mockPayload = {
        sub: 'google-sub-staff',
        email: staffEmail,
        email_verified: true,
        name: 'Staff Attempt',
      };
      const blocked = await request(app).post('/api/auth/google').send({ credential: 'valid-google-jwt' });
      assert.equal(blocked.status, 403);
      assert.match(blocked.body.error, /citizens only/i);
    }
    for (const role of ['admin', 'officer', 'worker']) {
      const skipped = await sendGoogleLoginEmail({ user: { role, name: 'Staff', email: `${role}@example.com` } });
      assert.equal(skipped.sent, false);
      assert.equal(skipped.skipped, true);
    }
    assert.equal(sentEmails.length, 2);
  } finally {
    globalThis.fetch = origFetch;
    verifyStub.mock.restore();
    mailStub.mock.restore();
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
    if (prevSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = prevSmtpHost;
    if (prevSmtpUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = prevSmtpUser;
    if (prevSmtpPass === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = prevSmtpPass;
  }
});

test('Google sign-in grants the verified session while a delayed welcome email is still in progress', async t => {
  const settings = { GOOGLE_CLIENT_ID: 'slow-mail.apps.googleusercontent.com', RESEND_API_KEY: 'mock-mail' };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ audience }) => {
    assert.equal(audience, settings.GOOGLE_CLIENT_ID);
    return { getPayload: () => ({ sub: 'slow-mail', email: 'slow-mail@example.test', email_verified: true }) };
  });
  let sent = 0;
  let finish;
  const blocked = new Promise(resolve => { finish = resolve; });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(JSON.parse(options.body).subject, 'Welcome to CivicFix!');
    sent++;
    await blocked;
    return new Response(JSON.stringify({ id: 'mock-id' }), { status: 200 });
  });
  try {
    const result = await request(app).post('/api/auth/google').send({ credential: 'slow-mail-confirmation' })
      .timeout({ deadline: 5000 }).expect(201);
    assert.equal(sent, 1);
    assert.deepEqual(result.body.emailNotification, { pending: true });
    await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + result.body.token).expect(200);
  } finally { finish(); }
});

test('Enforces strict cross-category RBAC across all protected portals', async () => {
  const citAdmin = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${citizenToken}`);
  assert.equal(citAdmin.status, 403);

  const citOff = await request(app).get('/api/officer/overview').set('Authorization', `Bearer ${citizenToken}`);
  assert.equal(citOff.status, 403);

  const offWorker = await request(app).get('/api/worker/tasks').set('Authorization', `Bearer ${officerToken}`);
  assert.equal(offWorker.status, 403);

  const wrkMy = await request(app).get('/api/complaints/my').set('Authorization', `Bearer ${workerToken}`);
  assert.equal(wrkMy.status, 403);
});

test('AI Fake-Image Verification flags AI-generated signatures and reused photo hashes', async () => {
  // Minimal valid PNG header + IHDR (1024x1024) + Midjourney tEXt metadata
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4);
  ihdr.writeUInt32BE(1024, 8);
  ihdr.writeUInt32BE(1024, 12);
  const metaText = Buffer.from('tEXtSoftware\0Midjourney v6 AI-generated');
  const fakePng = Buffer.concat([pngHeader, ihdr, metaText, Buffer.alloc(5000)]);

  const fakeRes = await request(app)
    .post('/api/ai/verify-image').set('Authorization', 'Bearer ' + citizenToken)
    .attach('image', fakePng, 'midjourney_pothole.png');
  assert.equal(fakeRes.status, 200);
  assert.equal(fakeRes.body.aiGeneratedLikelihood, 'High');
  assert.equal(fakeRes.body.verificationStatus, 'Suspicious');
  assert.ok(fakeRes.body.detectedSoftware.includes('Midjourney'));

  // Authentic camera-tagged JPEG upload + duplicate reuse check
  const camJpeg = cameraFrame();
  const photo = await uploadFrame(app,citizenToken,'Damaged roads',16.52,80.66,camJpeg);
  assert.equal(photo.verification.imageQuality.problemMatch.provider,'manual_review');
  const compRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Road damage near Gunadala',
      description: 'Asphalt cracked near Gunadala junction.',
      category: 'Damaged roads',
      lat: 16.52,
      lng: 80.66,
      address: 'Gunadala, Vijayawada',
      ...evidence(photo,16.52,80.66),
    });
  assert.equal(compRes.status,201);
  const retry = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Road damage near Gunadala',
      description: 'Asphalt cracked near Gunadala junction.',
      category: 'Damaged roads',
      lat: 16.52,
      lng: 80.66,
      address: 'Gunadala, Vijayawada',
      ...evidence(photo,16.52,80.66),
    });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.complaint.complaintId, compRes.body.complaint.complaintId);
  const duplicate = await uploadFrame(app,citizenToken,'Damaged roads',16.52,80.66,camJpeg);
  assert.equal(duplicate.verification.isDuplicateImage,true);
  await approve(app,adminToken,compRes.body.complaint._id);
  const offVerify = await request(app)
    .patch(`/api/officer/complaints/${compRes.body.complaint._id}/verify-authenticity`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ decision: 'Approved Authentic', note: 'Verified real road damage.' });
  assert.equal(offVerify.status, 200);
  assert.equal(offVerify.body.complaint.imageVerification.officerReviewStatus, 'Approved Authentic');
});

test('AI analyzes English and Telugu complaint inputs with advisory metadata and duplicate detection', async () => {
  const resEn = await request(app)
    .post('/api/ai/analyze').set('Authorization', 'Bearer ' + citizenToken)
    .send({
      text: 'Uncovered pothole cluster near Siddhartha College Gate causing traffic hazard',
      lat: 16.5062,
      lng: 80.648,
      address: 'Siddhartha Nagar Main Road, Vijayawada',
    });
  assert.equal(resEn.status, 200);
  assert.equal(resEn.body.suggestedCategory, 'Potholes');
  assert.equal(resEn.body.isAdvisoryOnly, true);
  assert.ok(resEn.body.potentialDuplicates.length > 0);

  const resTe = await request(app)
    .post('/api/ai/analyze').set('Authorization', 'Bearer ' + citizenToken)
    .send({
      text: 'మా వీధిలో రోడ్డు గుంతలు ఉన్నాయి నీరు నిలిచిపోతోంది',
    });
  assert.equal(resTe.status, 200);
  assert.equal(resTe.body.detectedLanguage, 'te');
  assert.equal(resTe.body.suggestedCategory, 'Potholes');
});

test('Executes end-to-end grievance lifecycle: Submit -> Officer Assign -> Worker Resolve -> Citizen Verify', async () => {
  const submitRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      ...evidence(await uploadFrame(app,citizenToken,'Potholes',16.515,80.635),16.515,80.635),
      title: 'Hazardous pothole at Eluru Road Junction',
      description: 'Deep pothole near school crossing creating severe hazard for commuters.',
      category: 'Potholes',
      lat: 16.515,
      lng: 80.635,
      address: 'Eluru Road Junction, Vijayawada',
      city: 'Vijayawada',
      priority: 'High',
    });
  assert.equal(submitRes.status, 201);
  createdComplaintMongoId = submitRes.body.complaint._id;
  createdComplaintCode = submitRes.body.complaint.complaintId;

  await approve(app,adminToken,createdComplaintMongoId);
  const offApprove = await request(app)
    .patch(`/api/officer/complaints/${createdComplaintMongoId}/verify`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ decision: 'approve', requiredWorkerType: 'Road & Civil Crew' });
  assert.equal(offApprove.status, 200);
  assert.equal(offApprove.body.complaint.status, 'Approved');

  const assignRes = await request(app)
    .post(`/api/officer/complaints/${createdComplaintMongoId}/assign`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({
      workerId,
      instructions: 'Patch immediately with asphalt.',
      priority: 'Critical',
    });
  assert.equal(assignRes.status, 201);
  assert.equal(assignRes.body.complaint.status, 'Approved');
  assert.equal(assignRes.body.assignment.status, 'Pending Acknowledgement');

  const ackRes = await request(app)
    .patch(`/api/worker/tasks/${createdComplaintMongoId}/acknowledge`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({});
  assert.equal(ackRes.status, 200);
  assert.equal(ackRes.body.complaint.status, 'Assigned');

  const progressRes = await request(app)
    .patch(`/api/worker/tasks/${createdComplaintMongoId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({ status: 'In Progress', note: 'Arrived on site with crew.' });
  assert.equal(progressRes.status, 200);
  assert.equal(progressRes.body.complaint.status, 'In Progress');

  const after = await uploadFrame(app,workerToken,'Potholes',16.515,80.635,cameraFrame(),'resolution_evidence');
  // Worker cannot directly set 'Resolved'
  const directResolveRes = await request(app)
    .patch(`/api/worker/tasks/${createdComplaintMongoId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({ status: 'Resolved', resolutionImages: [{ attachmentId: after.attachmentId }], attachmentIds: [after.attachmentId] });
  assert.equal(directResolveRes.status, 403);

  const pendingVerRes = await request(app)
    .patch(`/api/worker/tasks/${createdComplaintMongoId}/progress`)
    .set('Authorization', `Bearer ${workerToken}`)
    .send({
      status: 'Pending Verification',
      resolutionNotes: 'Pothole filled and compacted.',
      resolutionImages: [{ attachmentId: after.attachmentId }], attachmentIds: [after.attachmentId],
    });
  assert.equal(pendingVerRes.status, 200);
  assert.equal(pendingVerRes.body.complaint.status, 'Pending Verification');

  const offResolveRes = await request(app)
    .patch(`/api/officer/complaints/${createdComplaintMongoId}/verify-completion`)
    .set('Authorization', `Bearer ${officerToken}`)
    .send({ decision: 'resolve', note: 'Verified repaired asphalt surface.' });
  assert.equal(offResolveRes.status, 200);
  assert.equal(offResolveRes.body.complaint.status, 'Resolved');

  const verifyRes = await request(app)
    .post(`/api/complaints/${createdComplaintMongoId}/verify`)
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({ action: 'verify', rating: 5, comment: 'Excellent rapid repair!' });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.body.complaint.status, 'Citizen Verified');

  const trackRes = await request(app).get(`/api/complaints/track/${createdComplaintCode}`).set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(trackRes.status, 200);
  assert.ok(trackRes.body.complaint.statusHistory.length >= 5);
  assert.ok(trackRes.body.qrDataUrl.includes('data:image/png;base64'));
});

test('Prevents duplicate community votes from the same user', async () => {
  const first = await request(app)
    .post(`/api/community/complaints/${createdComplaintMongoId}/vote`)
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({ voteType: 'support', comment: 'Important fix!' });
  assert.equal(first.status, 201);

  const dup = await request(app)
    .post(`/api/community/complaints/${createdComplaintMongoId}/vote`)
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({ voteType: 'support' });
  assert.equal(dup.status, 409);
});

test('CivicBot answers tracking queries accurately without inventing statuses', async () => {
  const foundRes = await request(app)
    .post('/api/ai/civicbot').set('Authorization', 'Bearer ' + citizenToken)
    .send({ message: `Check status for ${createdComplaintCode}` });
  assert.equal(foundRes.status, 200);
  assert.ok(foundRes.body.reply.includes(createdComplaintCode));
  assert.ok(foundRes.body.reply.includes('Citizen Verified'));

  const missingRes = await request(app)
    .post('/api/ai/civicbot').set('Authorization', 'Bearer ' + citizenToken)
    .send({ message: 'Status of CFX-UNKNOWN-9999' });
  assert.equal(missingRes.status, 200);
  assert.ok(missingRes.body.reply.includes('no matching complaint'));
});

test('Admin overview & CSV export work for admin role', async () => {
  const adminRes = await request(app)
    .get('/api/admin/overview')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminRes.status, 200);
  assert.ok(adminRes.body.kpis.totalComplaints >= 12);
  assert.deepEqual(Object.keys(adminRes.body.accountServices).sort(), ['email','google']);
  assert.ok(Object.values(adminRes.body.accountServices).every(value => typeof value === 'boolean'));

  const csvRes = await request(app)
    .get('/api/admin/export/csv')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers['content-type'].includes('text/csv'));
});

test('Rejects unregistered credentials, invalid reset requests, removed demo routes, second admin creation, and notifies admin of activities', async () => {
  const unknownLogin = await request(app)
    .post('/api/auth/login/citizen')
    .send({ email: 'notindb@example.com', password: 'Password123' });
  assert.equal(unknownLogin.status, 401);

  const resetRes = await request(app).post('/api/auth/forgot-password').send({ email: 'bad-email' });
  assert.equal(resetRes.status, 400);

  const demoListRes = await request(app).get('/api/auth/demo-accounts');
  assert.equal(demoListRes.status, 404);

  const secondAdmin = await request(app)
    .post('/api/admin/users')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Second Admin', email: 'admin2@example.com', password: 'Password123', role: 'admin' });
  assert.equal(secondAdmin.status, 403);

  const adminNotifs = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminNotifs.status, 200);
  assert.ok(adminNotifs.body.notifications.some((n) => n.title.includes('Admin Notice:')));
});

test('Admin-controlled staff provisioning, first-login password change, deactivation, and password reset', async () => {
  // Public registration cannot create officer or worker accounts
  for (const attemptedRole of ['officer', 'worker']) {
    const pubReg = await request(app).post('/api/auth/register').send({
      name: `Public ${attemptedRole}`,
      email: `pub.${attemptedRole}@example.com`,
      password: 'Password123',
      role: attemptedRole,
      city: 'Vijayawada',
    });
    assert.equal(pubReg.status, 201);
    assert.equal(pubReg.body.user.role, 'citizen');
  }

  // Non-admin cannot create staff accounts
  const nonAdminCreate = await request(app)
    .post('/api/admin/users')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({ name: 'Blocked Officer', email: 'blocked.off@example.com', temporaryPassword: 'TempPass123!', role: 'officer' });
  assert.equal(nonAdminCreate.status, 403);

  // Admin creates Officer and Field Worker with temporary passwords
  const createOfficer = await request(app)
    .post('/api/admin/users')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Ward Officer One', email: 'ward.officer1@example.com', temporaryPassword: 'TempOfficer123!', role: 'officer', city: 'Vijayawada' });
  assert.equal(createOfficer.status, 201);
  assert.equal(createOfficer.body.user.role, 'officer');
  assert.equal(createOfficer.body.user.mustChangePassword, true);

  const createWorker = await request(app)
    .post('/api/admin/users')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Field Worker One', email: 'field.worker1@example.com', temporaryPassword: 'TempWorker123!', role: 'worker', city: 'Vijayawada' });
  assert.equal(createWorker.status, 201);
  assert.equal(createWorker.body.user.role, 'worker');
  assert.equal(createWorker.body.user.mustChangePassword, true);

  // First login flags mustChangePassword and blocks workspace until changed
  const firstOffLogin = await request(app)
    .post('/api/auth/login/officer')
    .send({ email: 'ward.officer1@example.com', password: 'TempOfficer123!' });
  assert.equal(firstOffLogin.status, 200);
  assert.equal(firstOffLogin.body.user.mustChangePassword, true);

  const blockedDash = await request(app)
    .get('/api/officer/overview')
    .set('Authorization', `Bearer ${firstOffLogin.body.token}`);
  assert.equal(blockedDash.status, 403);
  assert.equal(blockedDash.body.code, 'PASSWORD_CHANGE_REQUIRED');

  // Cannot reuse temporary password as new password
  const samePw = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${firstOffLogin.body.token}`)
    .send({ currentPassword: 'TempOfficer123!', newPassword: 'TempOfficer123!' });
  assert.equal(samePw.status, 400);

  // Officer sets new private password and gains access to Officer dashboard only
  const offChanged = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${firstOffLogin.body.token}`)
    .send({ currentPassword: 'TempOfficer123!', newPassword: 'NewOfficerPass456!' });
  assert.equal(offChanged.status, 200);
  assert.equal(offChanged.body.user.mustChangePassword, false);
  assert.ok(offChanged.body.token);

  const offOldPw = await request(app)
    .post('/api/auth/login/officer')
    .send({ email: 'ward.officer1@example.com', password: 'TempOfficer123!' });
  assert.equal(offOldPw.status, 401);

  const offDash = await request(app)
    .get('/api/officer/overview')
    .set('Authorization', `Bearer ${offChanged.body.token}`);
  assert.equal(offDash.status, 200);

  const offToWorker = await request(app)
    .get('/api/worker/tasks')
    .set('Authorization', `Bearer ${offChanged.body.token}`);
  assert.equal(offToWorker.status, 403);

  // Worker first-login password change & workspace isolation
  const firstWrkLogin = await request(app)
    .post('/api/auth/login/worker')
    .send({ email: 'field.worker1@example.com', password: 'TempWorker123!' });
  assert.equal(firstWrkLogin.status, 200);
  assert.equal(firstWrkLogin.body.user.mustChangePassword, true);

  const wrkChanged = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${firstWrkLogin.body.token}`)
    .send({ currentPassword: 'TempWorker123!', newPassword: 'NewWorkerPass456!' });
  assert.equal(wrkChanged.status, 200);
  assert.equal(wrkChanged.body.user.mustChangePassword, false);

  const wrkDash = await request(app)
    .get('/api/worker/tasks')
    .set('Authorization', `Bearer ${wrkChanged.body.token}`);
  assert.equal(wrkDash.status, 200);

  // Admin resets Officer password -> revokes old token & forces password change again
  const resetPw = await request(app)
    .post(`/api/admin/users/${createOfficer.body.user._id}/reset-password`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ temporaryPassword: 'ResetOfficer789!' });
  assert.equal(resetPw.status, 200);
  assert.equal(resetPw.body.mustChangePassword, true);

  const oldOffTokenCheck = await request(app)
    .get('/api/officer/overview')
    .set('Authorization', `Bearer ${offChanged.body.token}`);
  assert.equal(oldOffTokenCheck.status, 401);

  const postResetLogin = await request(app)
    .post('/api/auth/login/officer')
    .send({ email: 'ward.officer1@example.com', password: 'ResetOfficer789!' });
  assert.equal(postResetLogin.status, 200);
  assert.equal(postResetLogin.body.user.mustChangePassword, true);

  // Admin deactivates Worker account -> blocks login & active session
  const deactivate = await request(app)
    .patch(`/api/admin/users/${createWorker.body.user._id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ isActive: false });
  assert.equal(deactivate.status, 200);
  assert.equal(deactivate.body.user.isActive, false);

  const deactivatedWrkToken = await request(app)
    .get('/api/worker/tasks')
    .set('Authorization', `Bearer ${wrkChanged.body.token}`);
  assert.equal(deactivatedWrkToken.status, 401);

  const deactivatedWrkLogin = await request(app)
    .post('/api/auth/login/worker')
    .send({ email: 'field.worker1@example.com', password: 'NewWorkerPass456!' });
  assert.equal(deactivatedWrkLogin.status, 403);
});

test('Complaint verification, officer/worker email+dashboard alerts, ward assignment, and rejection lifecycle', async () => {
  const prevSmtpHost = process.env.SMTP_HOST;
  const prevSmtpUser = process.env.SMTP_USER;
  const prevSmtpPass = process.env.SMTP_PASS;
  const prevResendKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  process.env.SMTP_HOST = 'smtp.gmail.com';
  process.env.SMTP_USER = 'alerts@civicfix.dev';
  process.env.SMTP_PASS = 'app-password';

  const sentEmails = [];
  const mailStub = mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (mail) => {
      sentEmails.push(mail);
      return { messageId: `msg-${sentEmails.length}` };
    },
  }));

  try {
    // 1. Citizen submits a complaint -> Officer immediately gets dashboard + email alert
    const photo1 = await uploadFrame(app, citizenToken, 'Potholes', 16.515, 80.635);
    const createRes1 = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        ...evidence(photo1, 16.515, 80.635),
        title: 'Deep culvert crater on Benz Circle service road',
        description: 'Large crater near school bus stop blocking traffic.',
        category: 'Potholes',
        lat: 16.515,
        lng: 80.635,
        address: 'Benz Circle Service Road, Vijayawada',
        city: 'Vijayawada',
        priority: 'High',
      });
    assert.equal(createRes1.status, 201);
    const c1 = createRes1.body.complaint;

    const offEmailHit = sentEmails.find(
      (m) => m.to === 'officer@civicfix.demo' && m.subject.includes(c1.complaintId)
    );
    assert.ok(offEmailHit, 'Responsible Municipal Officer must receive email alert immediately');

    const offNotifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${officerToken}`);
    assert.equal(offNotifRes.status, 200);
    assert.ok(
      offNotifRes.body.notifications.some((n) => n.complaintCode === c1.complaintId),
      'Officer dashboard notification must be recorded'
    );

    // 2. Single Officer sees ALL complaints municipality-wide (including non-ROADS) and approves -> status Approved
    const waterPhoto = await uploadFrame(app, citizenToken, 'Water leakage', 16.515, 80.635);
    const waterRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        ...evidence(waterPhoto, 16.515, 80.635),
        title: 'Broken drinking water valve near MG Road',
        description: 'Continuous water wastage onto street.',
        category: 'Water leakage',
        lat: 16.515,
        lng: 80.635,
        address: 'MG Road, Vijayawada',
        city: 'Vijayawada',
      });
    assert.equal(waterRes.status, 201);

    const overviewRes = await request(app)
      .get('/api/officer/overview')
      .set('Authorization', `Bearer ${officerToken}`);
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.body.complaints.some((x) => x._id === waterRes.body.complaint._id), 'Single Officer sees cross-department complaints');
    assert.ok(Array.isArray(overviewRes.body.workerTypes) && overviewRes.body.workerTypes.includes('Road & Civil Crew'));

    const verifyRes = await request(app)
      .patch(`/api/officer/complaints/${c1._id}/verify`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        decision: 'approve',
        requiredWorkerType: 'Road & Civil Crew',
        note: 'Approved pothole hazard near school zone.',
      });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.complaint.status, 'Approved');
    assert.equal(verifyRes.body.complaint.requiredWorkerType, 'Road & Civil Crew');

    // 3. Cross-ward worker assignment is blocked without override; matching-ward worker receives alert and acknowledges -> Assigned
    const worker2 = overviewRes.body.workers.find((w) => w.email === 'worker2@civicfix.demo');
    const worker1 = overviewRes.body.workers.find((w) => w.email === 'worker@civicfix.demo');
    assert.ok(worker1 && worker2);

    if (c1.wardId && worker2.wardId && String(c1.wardId) !== String(worker2.wardId._id || worker2.wardId)) {
      const wrongWardRes = await request(app)
        .post(`/api/officer/complaints/${c1._id}/assign`)
        .set('Authorization', `Bearer ${officerToken}`)
        .send({ workerId: worker2._id, workerType: 'Road & Civil Crew' });
      assert.equal(wrongWardRes.status, 409);
    }

    const assignRes = await request(app)
      .post(`/api/officer/complaints/${c1._id}/assign`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        workerId: worker1._id,
        workerType: 'Road & Civil Crew',
        instructions: 'Bring hot-mix bitumen crew immediately.',
      });
    assert.equal(assignRes.status, 201);
    assert.equal(assignRes.body.complaint.status, 'Approved');
    assert.equal(assignRes.body.assignment.status, 'Pending Acknowledgement');
    assert.equal(assignRes.body.assignment.workerType, 'Road & Civil Crew');

    const wrkEmailHit = sentEmails.find(
      (m) => m.to === 'worker@civicfix.demo' && m.subject.includes(c1.complaintId)
    );
    assert.ok(wrkEmailHit, 'Assigned worker must receive email alert');

    const wrkNotifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${workerToken}`);
    assert.equal(wrkNotifRes.status, 200);
    assert.ok(
      wrkNotifRes.body.notifications.some((n) => n.complaintCode === c1.complaintId),
      'Assigned worker must receive dashboard notification'
    );

    const ackRes = await request(app)
      .patch(`/api/worker/tasks/${c1._id}/acknowledge`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({});
    assert.equal(ackRes.status, 200);
    assert.equal(ackRes.body.complaint.status, 'Assigned');

    // 4. Worker moves to In Progress & Pending Verification -> Officer orders rework -> Worker re-submits -> Officer marks Resolved
    const progRes = await request(app)
      .patch(`/api/worker/tasks/${c1._id}/progress`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'In Progress', note: 'Crew deployed on site.' });
    assert.equal(progRes.status, 200);

    const afterPhoto = await uploadFrame(app, workerToken, 'Potholes', 16.515, 80.635, cameraFrame(), 'resolution_evidence');
    const pendingRes = await request(app)
      .patch(`/api/worker/tasks/${c1._id}/progress`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        status: 'Pending Verification',
        resolutionNotes: 'Initial patch applied.',
        resolutionImages: [{ attachmentId: afterPhoto.attachmentId }],
        attachmentIds: [afterPhoto.attachmentId],
      });
    assert.equal(pendingRes.status, 200);
    assert.equal(pendingRes.body.complaint.status, 'Pending Verification');

    const reworkRes = await request(app)
      .patch(`/api/officer/complaints/${c1._id}/verify-completion`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ decision: 'rework', reason: 'Surface compaction incomplete near curb.' });
    assert.equal(reworkRes.status, 200);
    assert.equal(reworkRes.body.complaint.status, 'Reopened');
    assert.equal(reworkRes.body.complaint.completionVerification.reworkCount, 1);

    const progRes2 = await request(app)
      .patch(`/api/worker/tasks/${c1._id}/progress`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'In Progress', note: 'Re-compacting edge asphalt.' });
    assert.equal(progRes2.status, 200);

    const afterPhoto2 = await uploadFrame(app, workerToken, 'Potholes', 16.515, 80.635, cameraFrame(), 'resolution_evidence');
    const pendingRes2 = await request(app)
      .patch(`/api/worker/tasks/${c1._id}/progress`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        status: 'Pending Verification',
        resolutionNotes: 'Edge fully leveled and compacted.',
        resolutionImages: [{ attachmentId: afterPhoto2.attachmentId }],
        attachmentIds: [afterPhoto2.attachmentId],
      });
    assert.equal(pendingRes2.status, 200);
    assert.equal(pendingRes2.body.complaint.status, 'Pending Verification');

    const finalResolveRes = await request(app)
      .patch(`/api/officer/complaints/${c1._id}/verify-completion`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ decision: 'resolve', note: 'Verified satisfactory repair completion.' });
    assert.equal(finalResolveRes.status, 200);
    assert.equal(finalResolveRes.body.complaint.status, 'Resolved');

    // All members (Citizen, Worker, Officer, Admin) receive Done/Resolved notifications
    for (const [label, tok] of [
      ['citizen', citizenToken],
      ['worker', workerToken],
      ['officer', officerToken],
      ['admin', adminToken],
    ]) {
      const nRes = await request(app)
        .get('/api/notifications?lang=en')
        .set('Authorization', `Bearer ${tok}`);
      assert.equal(nRes.status, 200);
      assert.ok(
        nRes.body.notifications.some(
          (n) =>
            (n.complaintCode === c1.complaintId || n.message.includes(c1.complaintId) || n.title.includes(c1.complaintId)) &&
            /Resolved|Done|పరిష్కరించబడింది|समाधान/i.test(`${n.title} ${n.message}`)
        ),
        `${label} must receive Done/Resolved notification`
      );
    }

    const trackRes = await request(app)
      .get(`/api/complaints/track/${c1.complaintId}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    assert.equal(trackRes.status, 200);
    const statusesInHistory = trackRes.body.complaint.statusHistory.map((h) => h.toStatus);
    assert.ok(statusesInHistory.includes('Approved'));
    assert.ok(statusesInHistory.includes('Assigned'));
    assert.ok(statusesInHistory.includes('In Progress'));
    assert.ok(statusesInHistory.includes('Pending Verification'));
    assert.ok(statusesInHistory.includes('Reopened'));
    assert.ok(statusesInHistory.includes('Resolved'));

    // 5. Officer rejection workflow requires valid reason and blocks subsequent assignment
    const photo2 = await uploadFrame(app, citizenToken, 'Potholes', 16.52, 80.66);
    const createRes2 = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        ...evidence(photo2, 16.52, 80.66),
        title: 'Blurred night photo near highway',
        description: 'Submitting unclear picture for rejection test.',
        category: 'Potholes',
        lat: 16.52,
        lng: 80.66,
        address: 'Highway Bypass, Vijayawada',
        city: 'Vijayawada',
      });
    assert.equal(createRes2.status, 201);
    const c2 = createRes2.body.complaint;

    const badReject = await request(app)
      .patch(`/api/officer/complaints/${c2._id}/verify`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ decision: 'reject', rejectionReason: 'No' });
    assert.equal(badReject.status, 400);

    const rejectRes = await request(app)
      .patch(`/api/officer/complaints/${c2._id}/verify`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({
        decision: 'reject',
        rejectionReason: 'Insufficient visual evidence / blurred image',
      });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.complaint.status, 'Rejected');
    assert.equal(
      rejectRes.body.complaint.officerVerification.rejectionReason,
      'Insufficient visual evidence / blurred image'
    );

    const assignRejected = await request(app)
      .post(`/api/officer/complaints/${c2._id}/assign`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ workerId: worker1._id });
    assert.equal(assignRejected.status, 409);

    const trackRejected = await request(app)
      .get(`/api/complaints/track/${c2.complaintId}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    assert.equal(trackRejected.status, 200);
    assert.equal(trackRejected.body.complaint.status, 'Rejected');
    assert.equal(
      trackRejected.body.complaint.officerVerification.rejectionReason,
      'Insufficient visual evidence / blurred image'
    );
  } finally {
    mailStub.mock.restore();
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
    if (prevSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = prevSmtpHost;
    if (prevSmtpUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = prevSmtpUser;
    if (prevSmtpPass === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = prevSmtpPass;
  }
});

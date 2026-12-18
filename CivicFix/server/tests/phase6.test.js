import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';

let app;
let citizenToken;
let adminToken;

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

test('GET /api/public/accountability returns KPIs, SLA %, rankings, heatmap & hides citizen PII', async () => {
  const res = await request(app).get('/api/public/accountability').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(res.status, 200);
  assert.equal(res.body.scope, 'public');
  assert.ok(res.body.kpis.totalComplaints >= 11);
  assert.ok(typeof res.body.kpis.slaCompliancePct === 'number');
  assert.ok(typeof res.body.kpis.fakeRatePct === 'number');
  assert.ok(typeof res.body.kpis.duplicateRatePct === 'number');
  assert.ok(Array.isArray(res.body.departmentPerformance) && res.body.departmentPerformance.length > 0);
  assert.ok(Array.isArray(res.body.wardPerformance) && res.body.wardPerformance.length > 0);
  assert.ok(Array.isArray(res.body.officerRankings) && res.body.officerRankings.length > 0);
  assert.ok(Array.isArray(res.body.heatmapPoints) && res.body.heatmapPoints.length >= 11);

  // Strict PII check on public accountability payload
  const serialized = JSON.stringify(res.body);
  assert.equal(serialized.includes('citizen@civicfix.demo'), false);
  assert.equal(serialized.includes('+91-98480-00001'), false);
  assert.equal(serialized.includes('officer@civicfix.demo'), false);
  assert.equal(res.body.heatmapPoints[0].citizenId, undefined);
});

test('Accountability filters by area and category narrow metrics and CSV/PDF exports work', async () => {
  const filtered = await request(app).get('/api/public/accountability?area=Vijayawada&category=Potholes').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(filtered.status, 200);
  assert.ok(filtered.body.kpis.totalComplaints >= 1);
  assert.ok(filtered.body.heatmapPoints.every((p) => p.city === 'Vijayawada' && p.category === 'Potholes'));

  const pubCsv = await request(app).get('/api/public/accountability/export/csv?area=Vijayawada').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(pubCsv.status, 200);
  assert.ok(pubCsv.headers['content-type'].includes('text/csv'));
  assert.ok(pubCsv.text.includes('Complaint ID'));
  assert.equal(pubCsv.text.includes('citizen@civicfix.demo'), false);

  const pubPdf = await request(app).get('/api/public/accountability/export/pdf?area=Vijayawada').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(pubPdf.status, 200);
  assert.ok(pubPdf.headers['content-type'].includes('application/pdf'));
});

test('Admin accountability endpoints enforce admin RBAC and return full metrics & exports', async () => {
  const citDeny = await request(app)
    .get('/api/admin/accountability')
    .set('Authorization', `Bearer ${citizenToken}`);
  assert.equal(citDeny.status, 403);

  const admRes = await request(app)
    .get('/api/admin/accountability')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(admRes.status, 200);
  assert.equal(admRes.body.scope, 'admin');
  assert.ok(admRes.body.officerRankings[0].email);

  const admCsv = await request(app)
    .get('/api/admin/accountability/export/csv')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(admCsv.status, 200);
  assert.ok(admCsv.headers['content-type'].includes('text/csv'));

  const admPdf = await request(app)
    .get('/api/admin/accountability/export/pdf')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(admPdf.status, 200);
  assert.ok(admPdf.headers['content-type'].includes('application/pdf'));
});

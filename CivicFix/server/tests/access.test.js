import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { ensureAdmin } from '../src/config/bootstrap.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { User, Complaint, Attachment, Notification } from '../src/models/index.js';
import { ticket, cameraFrame, uploadFrame, evidence } from './camera.js';

let app, alice, bob, admin;
const password = randomBytes(16).toString('hex');
const lat = 16.4987, lng = 80.6562;
const auth = (req, actor) => req.set('Authorization','Bearer ' + actor.token);
const register = name => request(app).post('/api/auth/register').send({ name, email: name + '@example.test', password, role: 'admin' });
before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.USE_MEMORY_DB = 'true';
  process.env.ADMIN_EMAIL = 'reviewer@example.test';
  process.env.ADMIN_PASSWORD = password;
  await connectDatabase();
  await ensureAdmin();
  app = createApp();
  admin = (await request(app).post('/api/auth/login/admin').send({email:process.env.ADMIN_EMAIL,password})).body;
  alice = (await register('Alice')).body;
  bob = (await register('Bob')).body;
});
after(async () => { await disconnectDatabase(); });

test('Initialization creates just one administrator and reuses the same account',async () => {
  const original = await User.findOne({role:'admin'});
  assert.equal(String((await ensureAdmin())._id),String(original._id));
  assert.equal(await User.countDocuments({role:'admin'}),1);
  assert.equal(alice.user.role,'citizen');
  const portal = await request(app).post('/api/auth/login').send({ email:original.email, password, expectedRole:'admin' });
  assert.equal(portal.status,403);
  assert.equal((await auth(request(app).get('/api/admin/verification-queue'),bob)).status,403);
  assert.equal((await auth(request(app).get('/api/admin/verification-queue'),admin)).status,200);
  assert.equal((await auth(request(app).patch('/api/admin/users/'+bob.user.id),admin).send({role:'admin'})).status,403);
  assert.equal((await register('Alice')).status,409);
  const stored = await User.findById(alice.user.id).select('+passwordHash');
  assert.notEqual(stored.passwordHash,password);
  assert.equal(await stored.comparePassword(password),true);
});
test('Guests cannot read maps, track complaints, access media or request AI checks',async () => {
  for (const path of ['/api/complaints/public','/api/complaints/track/CFX-UNKNOWN','/api/community/feed','/api/notifications','/api/public/summary','/api/ai/languages','/uploads/example.jpg']) {
    assert.equal((await request(app).get(path)).status,401,path);
  }
  assert.equal((await request(app).post('/api/complaints/capture-session')).status,401);
  assert.equal((await request(app).post('/api/ai/analyze')).status,401);
});
test('Camera tickets expire, belong to the correct citizen, and cannot be used twice',async () => {
  const id = await ticket(app,alice.token);
  const capturedAt = new Date().toISOString();
  const geo = { lat, lng, accuracyMeters: 10, capturedAt };
  const send = (who,overrides = {}) => auth(request(app).post('/api/complaints/upload'),who).field('category','Potholes')
    .field('captureMetadata',JSON.stringify([{ ticket:id,captureMethod:'getUserMedia',geo,capturedAt,...overrides }]))
    .attach('images',cameraFrame(),'live.jpg');
  assert.equal((await send(bob)).status,400);
  assert.equal((await send(alice,{captureMethod:'camera_input'})).status,400);
  assert.equal((await send(alice,{geo:{...geo,capturedAt:'2000-01-01T00:00:00Z'}})).status,400);
  assert.equal((await send(alice,{geo:{...geo,lat:91}})).status,400);
  assert.equal((await send(alice)).status,201);
  assert.equal((await send(alice)).status,400);
});
test('API cannot substitute another category, photo, account, GPS fix, or fake approval', async () => {
  const img = await uploadFrame(app,alice.token,'Potholes',lat,lng);
  const data = { title:'Broken street surface',description:'Large hole alongside shopping centre',category:'Potholes',
    lat,lng,address:'Main Road',...evidence(img,lat,lng) };
  const post = (extra, person=alice) => auth(request(app).post('/api/complaints'),person).send({...data,...extra});
  assert.equal((await post({},bob)).status,400);
  for (const bad of [{category:'Water leakage'},{images:[]},{images:[...data.images,...data.images]}, {lat:0},
    {isDemoModeRun:true},{submissionMetadata:null},{submissionMetadata:{...data.submissionMetadata,consentAccepted:false}},
    {submissionMetadata:{...data.submissionMetadata,source:'api'}},{images:[{...data.images[0],url:'https://example.test/other.jpg'}]}]) {
    assert.equal((await post(bad)).status,400);
  }
  for (const gps of [{lat:null},{lng:230},{accuracyMeters:-1},{accuracyMeters:null},{capturedAt:'2001-01-01T00:00:00Z'},{capturedAt:'garbage'}]) {
    const submitLocation={...data.submissionMetadata.submitLocation,...gps};
    assert.equal((await post({submissionMetadata:{...data.submissionMetadata,submitLocation}})).status,400);
  }
  const result=await post({imageVerification:{verificationStatus:'Authentic'},validationResult:{status:'AUTO_APPROVED'},
    images:[{...data.images[0],geoTag:{lat:0,lng:0}}]});
  assert.equal(result.status,201,JSON.stringify(result.body));
  assert.equal(result.body.complaint.images.length,1);
  assert.equal(result.body.complaint.images[0].geoTag.lat,lat);
  assert.equal(result.body.validationResult.status,'NEEDS_MANUAL_REVIEW');
  const replay = await post({});
  assert.equal(replay.status,200);
  assert.equal(replay.body.complaint._id,result.body.complaint._id);
  assert.equal(await Complaint.countDocuments(),1);
  assert.equal((await request(app).get(img.url)).status,401);
  assert.equal((await auth(request(app).get(img.url),bob)).status,404);
  assert.equal((await auth(request(app).get(img.url),admin)).status,200);
  const report = result.body.complaint;
  const appeal = await auth(request(app).post('/api/complaints/'+report._id+'/appeal'),alice).send({reason:'Extra evidence',images:[img]});
  assert.equal(appeal.status,400);
  assert.equal((await auth(request(app).get('/api/complaints/track/'+report.complaintId),bob)).status,404);
  assert.equal(await Attachment.countDocuments({complaintId:report._id}),1);
  const notices = await Notification.find({userId:admin.user.id}).lean();
  for (const event of ['USER REGISTERED','COMPLAINT CREATED','VALIDATION PIPELINE DECISION']) {
    assert.ok(notices.some(n=>n.title.includes(event)));
  }
  assert.ok(!JSON.stringify(notices).includes(password));
});
test('Municipal officer without department can view linked complaint evidence only', async () => {
  const officerUser = await User.create({
    name: 'Municipal Photo Reviewer', email: 'photo-officer@example.test', role: 'officer',
    passwordHash: await User.hashPassword(password), departmentId: null, mustChangePassword: false,
  });
  const login = await request(app).post('/api/auth/login/officer').send({ email: officerUser.email, password });
  assert.equal(login.status, 200);
  const officer = login.body;
  const report = await Complaint.findOne({ citizenId: alice.user.id });
  assert.ok(report?.images?.[0]?.url);
  const url = report.images[0].url;
  // Officer overview already grants access to all these complaints, including pending reviews.
  assert.equal((await auth(request(app).get('/api/officer/overview'),officer)).status, 200);
  const media = await auth(request(app).get(url),officer);
  assert.equal(media.status,200);
  assert.ok(media.headers['content-type']?.startsWith('image/'));
  assert.equal((await auth(request(app).get(url),bob)).status,404);
  const unpublished = await uploadFrame(app,alice.token,'Potholes',lat,lng);
  assert.equal((await auth(request(app).get(unpublished.url),officer)).status,404);
  await User.updateOne({_id:officerUser._id},{mustChangePassword:true});
  assert.equal((await auth(request(app).get(url),officer)).status,403);
});
test('Only assigned workers can retrieve original evidence; role portal is enforced', async () => {
  const report = await Complaint.findOne({ citizenId: alice.user.id });
  const workers = [];
  for (let n = 0; n < 2; n++) {
    const worker = await User.create({
      name: 'Test Field Worker ' + n, email: 'photo-worker-' + n + '@example.test', role: 'worker',
      passwordHash: await User.hashPassword(password), mustChangePassword: false,
    });
    const login = await request(app).post('/api/auth/login/worker').send({ email: worker.email, password });
    assert.equal(login.status, 200);
    workers.push(login.body);
  }
  await Complaint.updateOne({_id:report._id},{assignedWorkerId:workers[0].user.id,status:'Assigned'});
  const url = report.images[0].url;
  assert.equal((await auth(request(app).get(url),workers[0])).status,200);
  assert.equal((await auth(request(app).get(url),workers[1])).status,404);
  assert.equal((await auth(request(app).get('/api/worker/tasks'),workers[0])).status,200);
  assert.equal((await auth(request(app).get('/api/worker/tasks'),alice)).status,403);
  const completion = await auth(request(app).patch('/api/worker/tasks/'+report._id+'/progress'),workers[0])
    .send({status:'Pending Verification'});
  assert.equal(completion.status,400);
});
test('Logout, deactivation and account removal revoke sessions', async () => {
  const me = who => auth(request(app).get('/api/auth/me'),who);
  assert.equal((await me(alice)).status,200);
  assert.equal((await auth(request(app).post('/api/auth/logout'),alice)).status,204);
  assert.equal((await me(alice)).status,401);
  await User.updateOne({_id:bob.user.id},{isActive:false});
  assert.equal((await me(bob)).status,401);
  await User.deleteOne({_id:bob.user.id});
  assert.equal((await me(bob)).status,401);
});

import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import fs from 'fs';
import path from 'path';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';
import { embedExifIntoJpeg, readGpsFromJpegExif } from '../src/services/exifService.js';

let app;
let citizenToken;

function makeDummyJpeg(extraText = 'Samsung SM-S918B FNumber ExposureTime') {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x30]),
    Buffer.from(`Exif\0\0${extraText}`.padEnd(46, '\0')),
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]),
    Buffer.alloc(5000, 0x33),
    Buffer.from([0xff, 0xd9]),
  ]);
}

before(async () => {
  process.env.USE_MEMORY_DB = 'true';
  await connectDatabase();
  await seedDatabase();
  app = createApp();

  const cit = await request(app)
    .post('/api/auth/login/citizen')
    .send({ email: 'citizen@civicfix.demo', password: fixturePassword });
  citizenToken = cit.body.token;
});

after(async () => {
  await disconnectDatabase();
});

test('EXIF service embeds and parses GPS coordinates, accuracy, and date in JPEG', () => {
  const baseJpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]),
    Buffer.alloc(200, 0x11),
    Buffer.from([0xff, 0xd9]),
  ]);

  const { buffer, embedded } = embedExifIntoJpeg(baseJpeg, {
    lat: 16.506214,
    lng: 80.648025,
    accuracyMeters: 12.5,
    capturedAt: '2026-12-16T10:30:00.000Z',
    captureMethod: 'getUserMedia',
  });

  assert.equal(embedded, true);
  const parsed = readGpsFromJpegExif(buffer);
  assert.ok(parsed);
  assert.ok(Math.abs(parsed.lat - 16.506214) < 0.0001);
  assert.ok(Math.abs(parsed.lng - 80.648025) < 0.0001);
  assert.equal(parsed.accuracyMeters, 12.5);
  assert.equal(parsed.gpsDateStamp, '2026:12:16');
});

test('GET /api/complaints/config returns configurable Phase 1 thresholds', async () => {
  const res = await request(app).get('/api/complaints/config').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(res.status, 200);
  assert.equal(res.body.minPhotosPerComplaint, 1);
  assert.equal(res.body.maxPhotosPerComplaint, 1);
  assert.equal(res.body.maxGpsAccuracyMeters, 50);
  assert.equal(res.body.requireLiveCamera, true);

  const geoRes = await request(app).get('/api/complaints/reverse-geocode?lat=16.4987&lng=80.6562').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(geoRes.status, 200);
  assert.equal(geoRes.body.city, 'Vijayawada');
  assert.ok(geoRes.body.wardName.includes('Benz Circle'));
  assert.equal(typeof geoRes.body.village, 'string');
  assert.equal(typeof geoRes.body.mandal, 'string');
  assert.equal(typeof geoRes.body.state, 'string');
  assert.equal(typeof geoRes.body.nearestLandmark, 'string');
  assert.ok(geoRes.body.placeDescription.includes('Vijayawada'));
  assert.ok(geoRes.body.placeDescription.includes('Benz Circle'));
});

test('POST /api/complaints/upload rejects gallery uploads and >1 photo', async () => {
  const jpeg = makeDummyJpeg();

  const galleryRes = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('captureMetadata', JSON.stringify([{ captureMethod: 'gallery' }]))
    .attach('images', jpeg, 'gallery.jpg');
  assert.equal(galleryRes.status, 400);
  assert.ok(galleryRes.body.error);

  const tooManyRes = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .attach('images', jpeg, '1.jpg')
    .attach('images', jpeg, '2.jpg');
  assert.equal(tooManyRes.status, 400);
  assert.match(tooManyRes.body.error, /exactly one/i);
});

test('Live upload embeds GPS EXIF into stored JPEG and complaint submission persists geo-tags', async () => {
  const jpeg = cameraFrame();
  const captureMeta = [
    {
      ticket: await ticket(app, citizenToken),
      capturedAt: new Date().toISOString(),
      captureMethod: 'getUserMedia',
      deviceInfo: {
        userAgent: 'TestAgent/1.0',
        platform: 'Android',
        language: 'en-IN',
        screenResolution: '412x915',
      },
      geo: {
        lat: 16.512345,
        lng: 80.641234,
        accuracyMeters: 14.2,
        capturedAt: new Date().toISOString(),
      },
    },
  ];

  const upRes = await request(app)
    .post('/api/complaints/upload')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('category','Potholes')
    .field('captureMetadata', JSON.stringify(captureMeta))
    .attach('images', jpeg, 'live_capture.jpg');

  assert.equal(upRes.status, 201);
  const uploaded = upRes.body.images[0];
  assert.equal(uploaded.hasExifGeoTag, true);
  assert.equal(uploaded.captureMethod, 'getUserMedia');
  assert.equal(uploaded.geoTag.lat, 16.512345);
  assert.equal(uploaded.geoTag.lng, 80.641234);
  assert.equal(uploaded.geoTag.accuracyMeters, 14.2);

  // Verify saved JPEG file actually contains embedded EXIF GPS
  const savedFile = path.resolve(process.cwd(), uploaded.url.replace(/^\//, ''));
  const fileBytes = fs.readFileSync(savedFile);
  const exifGps = readGpsFromJpegExif(fileBytes);
  assert.ok(exifGps);
  assert.ok(Math.abs(exifGps.lat - 16.512345) < 0.0001);
  assert.ok(Math.abs(exifGps.lng - 80.641234) < 0.0001);

  // Reject live_camera submission missing photos or submitLocation or consent
  const noPhotoRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Missing photo test',
      description: 'Should fail validation',
      category: 'Potholes',
      lat: 16.512345,
      lng: 80.641234,
      address: 'MG Road, Vijayawada',
      images: [],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        submitLocation: { lat: 16.512345, lng: 80.641234, accuracyMeters: 15, capturedAt: new Date().toISOString() },
      },
    });
  assert.equal(noPhotoRes.status, 400);

  // Valid live_camera submission
  const createRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Live geo-tagged pothole',
      description: 'Deep pothole captured via live camera.',
      category: 'Potholes',
      lat: 16.5124,
      lng: 80.6413,
      address: 'MG Road, Vijayawada',
      village: 'Patamata Lanka',
      mandal: 'Vijayawada Urban Mandal',
      state: 'Andhra Pradesh',
      images: [{ url: uploaded.url, attachmentId: uploaded.attachmentId, caption: 'Live evidence #1' }],
      attachmentIds: [uploaded.attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: {
          lat: 16.5124,
          lng: 80.6413,
          accuracyMeters: 11.5,
          capturedAt: new Date().toISOString(),
        },
        capturedPlace: {
          nearestLandmark: 'Benz Circle (~35 m)',
          village: 'Patamata Lanka',
          mandal: 'Vijayawada Urban Mandal',
          state: 'Andhra Pradesh',
        },
      },
    });

  assert.equal(createRes.status, 201);
  const c = createRes.body.complaint;
  assert.equal(c.submissionMetadata.source, 'live_camera');
  assert.equal(c.submissionMetadata.submitLocation.accuracyMeters, 11.5);
  assert.equal(c.village, 'Patamata Lanka');
  assert.equal(c.mandal, 'Vijayawada Urban Mandal');
  assert.equal(c.state, 'Andhra Pradesh');
  assert.equal(c.submissionMetadata.capturedPlace.nearestLandmark, 'Benz Circle (~35 m)');
  assert.ok(c.submissionMetadata.capturedPlace.summary.includes('MG Road, Vijayawada'));
  assert.ok(c.submissionMetadata.capturedPlace.summary.includes('Andhra Pradesh'));
  assert.equal(c.images[0].hasExifGeoTag, true);
  assert.equal(c.images[0].geoTag.lat, 16.512345);

  const trackRes = await request(app).get(`/api/complaints/track/${c.complaintId}`).set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.body.complaint.images[0].geoTag.lat, 16.512345);
  assert.equal(trackRes.body.complaint.images[0].hasExifGeoTag, true);
});

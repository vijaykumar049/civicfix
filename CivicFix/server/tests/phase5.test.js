import { ticket, cameraFrame, uploadFrame, evidence, approve } from './camera.js';
import fs from 'fs';
import path from 'path';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PNG } from 'pngjs';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { seedDatabase, fixturePassword } from './fixtures.js';
import { createApp } from '../src/app.js';

let app;
let citizenToken;

function makeLivePng() {
  const png = new PNG({ width: 160, height: 160 });
  for (let y = 0; y < 160; y += 1) {
    for (let x = 0; x < 160; x += 1) {
      const idx = (y * 160 + x) * 4;
      const dist = Math.hypot(x - 80, y - 80);
      let r = 120;
      let g = 120;
      let b = 120;
      if (dist < 32) {
        r = 35; g = 35; b = 40;
      } else if (y < 35) {
        r = 185 + ((x >> 2) % 30); g = 195; b = 210;
      } else {
        const p = ((Math.sin(x * 0.23) + Math.cos(y * 0.19)) * 28) | 0;
        r = Math.max(40, Math.min(220, 120 + p + (x % 7)));
        g = Math.max(40, Math.min(220, 118 + p + (y % 5)));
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

  const cit = await request(app)
    .post('/api/auth/login/citizen')
    .send({ email: 'citizen@civicfix.demo', password: fixturePassword });
  citizenToken = cit.body.token;
});

after(async () => {
  await disconnectDatabase();
});

test('GET /api/ai/languages returns extensible multilingual registry (en, te, hi)', async () => {
  const res = await request(app).get('/api/ai/languages').set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(res.status, 200);
  const codes = res.body.languages.map((l) => l.code);
  assert.ok(codes.includes('en'));
  assert.ok(codes.includes('te'));
  assert.ok(codes.includes('hi'));
});

test('POST /api/ai/voice-intake stores audio, translates Telugu/Hindi to English, and auto-fills category & description', async () => {
  const dummyAudio = Buffer.from('WEBM_DUMMY_AUDIO_STREAM_BYTES_FOR_TEST');
  const teTranscript = 'మా వీధిలో రోడ్డు గుంతలు ఉన్నాయి నీరు నిలిచిపోతోంది';

  const voiceRes = await request(app)
    .post('/api/ai/voice-intake')
    .set('Authorization', `Bearer ${citizenToken}`)
    .field('language', 'te')
    .field('transcript', teTranscript)
    .field('durationSeconds', '7')
    .attach('audio', dummyAudio, { filename: 'complaint.webm', contentType: 'audio/webm' });

  assert.equal(voiceRes.status, 200);
  assert.equal(voiceRes.body.hasVoiceRecording, true);
  assert.ok(voiceRes.body.audioUrl.startsWith('/uploads/audio/'));
  assert.equal(voiceRes.body.originalLanguage, 'te');
  assert.equal(voiceRes.body.originalText, teTranscript);
  assert.match(voiceRes.body.translatedEnglishText, /potholes/i);
  assert.equal(voiceRes.body.suggestedCategory, 'Potholes');

  const savedAudio = path.resolve(process.cwd(), voiceRes.body.audioUrl.replace(/^\//, ''));
  assert.equal(fs.existsSync(savedAudio), true);

  // Hindi translation check
  const hiRes = await request(app)
    .post('/api/ai/translate').set('Authorization', 'Bearer ' + citizenToken)
    .send({ text: 'हमारे मोहल्ले में कचरा जमा है और पानी का रिसाव है', sourceLanguage: 'hi' });
  assert.equal(hiRes.status, 200);
  assert.match(hiRes.body.translatedEnglishText, /garbage/i);
});

test('Voice complaint submission persists voiceMetadata and localizes tracking & notifications', async () => {
  const lat = 16.4988;
  const lng = 80.6562;
  const png = makeLivePng();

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
          geo: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
        },
      ])
    )
    .attach('images', cameraFrame(png), 'voice_pothole.jpg');
  assert.equal(up.status, 201);

  const createRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${citizenToken}`)
    .send({
      title: 'Road potholes in our street',
      description: 'In our street road potholes are present; water is stagnating.',
      category: 'Potholes',
      language: 'te',
      lat,
      lng,
      address: 'Benz Circle, Vijayawada',
      city: 'Vijayawada',
      wardName: 'Ward 1 - Benz Circle & MG Road',
      images: [{ url: up.body.images[0].url, attachmentId: up.body.images[0].attachmentId }],
      attachmentIds: [up.body.images[0].attachmentId],
      submissionMetadata: {
        source: 'live_camera',
        consentAccepted: true,
        consentTimestamp: new Date().toISOString(),
        submitLocation: { lat, lng, accuracyMeters: 10, capturedAt: new Date().toISOString() },
      },
      voiceMetadata: {
        hasVoiceRecording: true,
        audioUrl: '/uploads/audio/sample-voice.webm',
        audioMimeType: 'audio/webm',
        durationSeconds: 5,
        originalLanguage: 'te',
        originalText: 'మా వీధిలో రోడ్డు గుంతలు ఉన్నాయి',
        translatedEnglishText: 'In our street road potholes are present.',
      },
    });

  assert.equal(createRes.status, 201);
  const code = createRes.body.complaint.complaintId;
  assert.equal(createRes.body.complaint.voiceMetadata.originalLanguage, 'te');
  assert.equal(createRes.body.complaint.voiceMetadata.hasVoiceRecording, true);

  // Track in Telugu & Hindi
  const trackTe = await request(app).get(`/api/complaints/track/${code}?lang=te`).set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(trackTe.status, 200);
  assert.equal(trackTe.body.complaint.localizedCategory, 'రోడ్డు గుంతలు');
  assert.equal(trackTe.body.complaint.localizedStatus, 'పరిశీలనలో ఉంది');

  const trackHi = await request(app).get(`/api/complaints/track/${code}?lang=hi`).set('Authorization', 'Bearer ' + citizenToken);
  assert.equal(trackHi.status, 200);
  assert.equal(trackHi.body.complaint.localizedCategory, 'सड़क के गड्ढे');
  assert.equal(trackHi.body.complaint.localizedStatus, 'समीक्षाधीन');

  // Notifications localized in user's preferred Telugu language
  const notifRes = await request(app)
    .get('/api/notifications?lang=te')
    .set('Authorization', `Bearer ${citizenToken}`);
  assert.equal(notifRes.status, 200);
  const latest = notifRes.body.notifications.find((n) => n.complaintCode === code);
  assert.ok(latest);
  assert.match(latest.title, /ఫిర్యాదు నమోదైంది/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import nodemailer from 'nodemailer';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { User } from '../src/models/index.js';

test('Citizen email OTP is private, single-use and revokes previous sessions', async t => {
  process.env.USE_MEMORY_DB = 'true';
  delete process.env.RESEND_API_KEY;
  Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'test', SMTP_PASS: 'test' });
  const mail = [];
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async msg => mail.push(msg) }));
  await connectDatabase();
  t.after(disconnectDatabase);
  const app = createApp();
  const post = (url, data) => request(app).post('/api/auth/' + url).send(data);
  const email = 'citizen@example.test';
  const password = 'previous-password';
  const newPassword = 'new-test-password';
  const signup = await post('register', { email, name: 'Citizen', password }).expect(201);
  const result = await post('forgot-password', { email }).expect(202);
  for (const address of [email, 'unknown@example.test']) {
    assert.deepEqual((await post('forgot-password', { email: address })).body, result.body);
  }
  assert.equal(mail.length, 1);
  const otp = mail[0].text.match(/\b\d{6}\b/)[0];
  assert.ok(!result.text.includes(otp));
  assert.equal((await User.findOne({ email })).passwordReset, undefined);
  await post('verify-reset-otp', { email, otp: otp === '123456' ? '654321' : '123456' }).expect(400);
  const { body: { resetToken } } = await post('verify-reset-otp', { email, otp }).expect(200);
  await post('verify-reset-otp', { email, otp }).expect(400);
  const reset = () => post('reset-password', { email, resetToken, newPassword });
  await reset().expect(204);
  await reset().expect(400);
  await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + signup.body.token).expect(401);
  await post('login/citizen', { email, password }).expect(401);
  await post('login/citizen', { email, password: newPassword }).expect(200);
});

test('Reset codes expire, reject a sixth guess and never issue a grant when email is disabled', async t => {
  process.env.USE_MEMORY_DB = 'true';
  for (const key of ['RESEND_API_KEY', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
    delete process.env[key];
  }
  const mail = [];
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async msg => mail.push(msg) }));
  await connectDatabase();
  t.after(disconnectDatabase);
  const app = createApp();
  const post = (url, data) => request(app).post('/api/auth/' + url).send(data);
  const email = 'otp-checks@example.test';
  await post('register', { email, name:'Test Citizen', password:'fixture-password' }).expect(201);
  await post('forgot-password', { email }).expect(503);
  assert.equal(mail.length, 0);
  assert.equal((await User.findOne({ email }).select('+passwordReset')).passwordReset?.codeHash, undefined);
  Object.assign(process.env, { SMTP_HOST:'smtp.example.test', SMTP_USER:'test', SMTP_PASS:'test' });
  await post('forgot-password', { email }).expect(202);
  const code = mail[0].text.match(/\b\d{6}\b/)[0];
  const verify = otp => post('verify-reset-otp', { email, otp }).expect(400);
  for (let i = 0; i < 5; i++) await verify(code === '000001' ? '000002' : '000001');
  await verify(code);
  await User.updateOne({ email }, { $set: { 'passwordReset.requestedAt':new Date(Date.now() - 61000) } });
  await post('forgot-password', { email }).expect(202);
  assert.equal(mail.length, 2);
  await User.updateOne({ email }, { $set: { 'passwordReset.expiresAt':new Date(Date.now() - 1000) } });
  await verify(mail[1].text.match(/\b\d{6}\b/)[0]);
});

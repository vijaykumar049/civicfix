import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import request from 'supertest';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

// Integration tests exercise the manual-review fallback deterministically.
// The separate model test invokes the real bundled ONNX model.
process.env.LOCAL_VISION = 'off';
export const cameraFrame = png => jpeg.encode(png ? PNG.sync.read(png) :
  { width: 192, height: 144, data: randomBytes(192 * 144 * 4) }, 91).data;

export async function ticket(app, token) {
  const res = await request(app).post('/api/complaints/capture-session').set('Authorization','Bearer ' + token);
  assert.equal(res.status,201);
  return res.body.ticket;
}
export async function uploadFrame(app, token, category, lat, lng, file = cameraFrame(), purpose = 'complaint_evidence') {
  const capturedAt = new Date().toISOString();
  const meta = { ticket: await ticket(app, token), captureMethod: 'getUserMedia', capturedAt, geo: { lat, lng, capturedAt, accuracyMeters: 11 } };
  const res = await request(app).post('/api/complaints/upload').set('Authorization','Bearer ' + token)
    .field('category',category).field('purpose',purpose).field('captureMetadata',JSON.stringify([meta])).attach('images',file,'live.jpg');
  assert.equal(res.status,201,JSON.stringify(res.body));
  return res.body.images[0];
}
export function evidence(image, lat, lng) {
  return { images: [{attachmentId:image.attachmentId}], attachmentIds: [image.attachmentId],
    submissionMetadata: {source:'live_camera', consentAccepted:true, submitLocation: {lat, lng, accuracyMeters:9,capturedAt:new Date().toISOString()}}};
}
export async function approve(app,token,id) {
  const res = await request(app).patch('/api/admin/complaints/' + id + '/verification-decision')
    .set('Authorization','Bearer ' + token).send({action:'approve', note:'Test human verification'});
  assert.equal(res.status,200,JSON.stringify(res.body));
  assert.equal(res.body.complaint.validationResult.status,'MANUALLY_APPROVED');
}

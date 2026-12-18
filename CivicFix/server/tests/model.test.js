import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localVision, compareLabels } from '../src/services/localVision.js';
import { analyzeDecodedImagePixels } from '../src/services/imageQualityService.js';

test('Bundled CLIP model loads, executes, and returns finite category and display scores', async () => {
  delete process.env.LOCAL_VISION;
  const result = await localVision({ width:224, height:224, data:Buffer.alloc(224*224*4,85) }, 'Potholes');
  assert.equal(result.provider,'local_clip');
  assert.ok(Number.isFinite(result.confidence) && Number.isFinite(result.screenConfidence));
  assert.equal(result.matches,false);
});

test('Screen patterns, different categories and ambiguous matches are flagged', () => {
  const data = Buffer.alloc(128*128*4);
  for(let i=0;i<128*128;i++) data.fill(i%2 ? 225 : 20, i*4, i*4+4);
  assert.ok(analyzeDecodedImagePixels({width:128,height:128,data}).pixelScreenScore>0.7);
  const scores={ Potholes:0.32, 'Water leakage':0.2, Display:0.19, Unrelated:0.15 };
  assert.equal(compareLabels(scores,'Potholes').matches,true);
  assert.equal(compareLabels(scores,'Water leakage').matches,false);
  assert.equal(compareLabels({...scores,Display:0.316},'Potholes').electronicScreenDetected,true);
  assert.equal(compareLabels({...scores,Unrelated:0.315},'Potholes').matches,false);
});

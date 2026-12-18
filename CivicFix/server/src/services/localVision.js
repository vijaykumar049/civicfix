import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
let ort;

const weights = new URL('../../models/vision_model_quantized.onnx', import.meta.url);
const labels = new URL('../../models/prompts.json', import.meta.url);
const expectedHash = '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299';
let ready;
async function load() {
  ort = await import('onnxruntime-web');
  const bytes = await readFile(weights);
  if (createHash('sha256').update(bytes).digest('hex') !== expectedHash) throw new Error('Unexpected CLIP weights');
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
  const prompts = JSON.parse(await readFile(labels, 'utf8'));
  return { session, prompts };
}

// CLIP ViT-B/32: centered square crop, bilinear sampling, RGB channel normalization, NCHW.
function prepare({ width, height, data }) {
  const side = Math.min(width, height);
  const n = 224;
  const means = [0.48145466, 0.4578275, 0.40821073];
  const deviations = [0.26862954, 0.26130258, 0.27577711];
  const array = new Float32Array(3 * n * n);
  for (let y = 0; y < n; y++) {
    const v = Math.max(0, (height - side) / 2 + (y + 0.5) * side / n - 0.5);
    const y0 = Math.floor(v), y1 = Math.min(height - 1, y0 + 1), dy = v - y0;
    for (let x = 0; x < n; x++) {
      const u = Math.max(0, (width - side) / 2 + (x + 0.5) * side / n - 0.5);
      const x0 = Math.floor(u), x1 = Math.min(width - 1, x0 + 1), dx = u - x0;
      for (let c = 0; c < 3; c++) {
        const row = sy => data[4 * (sy * width + x0) + c] * (1 - dx) + data[4 * (sy * width + x1) + c] * dx;
        const sample = row(y0) * (1 - dy) + row(y1) * dy;
        array[c * n * n + y * n + x] = (sample / 255 - means[c]) / deviations[c];
      }
    }
  }
  return new ort.Tensor('float32', array, [1, 3, n, n]);
}

export function compareLabels(scores, category) {
  const ranked = Object.entries(scores).sort((a,b) => b[1] - a[1]);
  const [best, similarity] = ranked[0];
  const difference = similarity - ranked[1][1];
  // Relative CLIP scores are advisory, not calibrated probabilities.
  const matches = best === category && similarity >= 0.215 && difference >= 0.012;
  const screen = scores.Display >= 0.19 && scores.Display >= similarity - 0.012;
  const confidence = matches ? Math.min(0.96, 0.6 + 5 * difference) : Math.min(0.49, Math.max(0, scores[category] || 0));
  const reason = matches ? 'Local CLIP found visual support for ' + category + '.'
    : 'Local CLIP could not confidently confirm ' + category + '. Closest visual label: ' + best + '. A reviewer will check.';
  return {
    provider: 'local_clip', matches, confidence: Number(confidence.toFixed(2)), reason,
    electronicScreenDetected: screen, screenConfidence: screen ? 0.72 : 0.1,
    screenReason: screen ? 'The photo resembles an electronic display.' : 'No strong display resemblance.',
    looksAiGenerated: false
  };
}

let queue = Promise.resolve();
export async function localVision(decoded, category) {
  if (!decoded || !category || process.env.LOCAL_VISION === 'off') throw new Error('Local vision unavailable');
  ready ??= load();
  const { session, prompts } = await ready;
  const input = prepare(decoded);
  const pending = queue.then(() => session.run({ pixel_values: input }));
  queue = pending.then(() => {}, () => {});
  const output = (await pending).image_embeds.data;
  const norm = Math.hypot(...output);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Empty embedding');
  const scores = {};
  for (const prompt of prompts) {
    const score = prompt.vector.reduce((sum, v, i) => sum + v * output[i], 0) / norm;
    scores[prompt.category] = Math.max(scores[prompt.category] ?? -1, score);
  }
  return compareLabels(scores, category);
}

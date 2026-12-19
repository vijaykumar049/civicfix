import { GoogleGenerativeAI } from '@google/generative-ai';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.8-flash'];

function getApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && !/\s/.test(key) ? key : null;
}
function configuredModel() {
  return (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL).replace(/^models\//, '');
}
function rawModel(name, options = {}) {
  const key = getApiKey();
  return key ? new GoogleGenerativeAI(key).getGenerativeModel(
    { ...options, model: name }, { timeout: 12000 }
  ) : null;
}
function safeStatus(error) {
  const status = Number(error?.status);
  return Number.isInteger(status) && status >= 400 && status < 600 ? status : null;
}

/** Shared Gemini client for complaint analysis, voice, translation and CivicBot. */
export function getGeminiModel(modelName, modelOptions = {}) {
  if (!getApiKey()) return null;
  if (modelName) return rawModel(modelName, modelOptions);
  return { generateContent: input => generateWithGeminiFallback(input, modelOptions) };
}

/** Try the configured model, then supported fallback models for transient/model errors. */
export async function generateWithGeminiFallback(input, modelOptions = {}) {
  if (!getApiKey()) return null;
  const models = [...new Set([configuredModel(), DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS])];
  let lastStatus = null;
  for (const name of models) {
    try {
      return await rawModel(name, modelOptions).generateContent(input);
    } catch (error) {
      lastStatus = safeStatus(error);
      // Credentials and invalid requests cannot be fixed by retrying another model.
      if ([400, 401, 403].includes(lastStatus)) break;
    }
  }
  // Do not expose upstream error URLs, keys, or citizen input in logs.
  throw new Error(`Gemini generation failed (${lastStatus ? 'HTTP ' + lastStatus : 'network/timeout'}).`);
}

/** Startup diagnostic: one small synthetic request, never blocks server readiness. */
export async function checkGeminiConnection() {
  if (!getApiKey()) {
    console.warn('[Gemini] Unconfigured or malformed API key.');
    return false;
  }
  try {
    const result = await generateWithGeminiFallback('Reply with OK.', {
      generationConfig: { maxOutputTokens: 256 }
    });
    if (!result?.response?.text()?.trim()) throw new Error('Empty response');
    console.info('[Gemini] Live generation check passed.');
    return true;
  } catch (error) {
    console.warn('[Gemini] Live generation check failed:', error.message);
    return false;
  }
}

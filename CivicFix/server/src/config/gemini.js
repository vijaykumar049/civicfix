import { GoogleGenerativeAI } from '@google/generative-ai';

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';
export const FALLBACK_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];

/**
 * Returns a configured Gemini GenerativeModel when GEMINI_API_KEY is present,
 * or null so callers fall back cleanly to local deterministic engines.
 */
export function getGeminiModel(modelName = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL, modelOptions = {}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || /\s/.test(apiKey)) return null; // Reject malformed multiline credentials without exposing them in logs.
  return new GoogleGenerativeAI(apiKey).getGenerativeModel(
    { model: modelName, ...modelOptions },
    { timeout: 12000 }
  );
}

/**
 * Runs a Gemini generation with automatic fallback across available Flash models
 * if the primary model experiences transient 503 load spikes or timeouts.
 */
export async function generateWithGeminiFallback(input, modelOptions = {}) {
  const primaryName = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const models = [...new Set([primaryName, ...FALLBACK_GEMINI_MODELS])];
  let lastError;
  for (const name of models) {
    const model = getGeminiModel(name, modelOptions);
    if (!model) return null;
    try {
      return await model.generateContent(input);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

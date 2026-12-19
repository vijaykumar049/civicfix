// Deprecated cloud-provider compatibility shim. CivicFix uses local processing only.
// Keep legacy imports safe without reading any API key or making external requests.
export const DEFAULT_GEMINI_MODEL = null;
export const FALLBACK_GEMINI_MODELS = [];
export function getGeminiModel() { return null; }
export async function generateWithGeminiFallback() { return null; }
export async function checkGeminiConnection() { return false; }

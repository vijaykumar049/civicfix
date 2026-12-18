import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getGeminiModel } from '../config/gemini.js';
import { detectLanguage, analyzeComplaintWithAI } from './aiService.js';
import { localizeStatus, localizePriority, localizeCategory } from '../config/languages.js';
import { AUDIO_UPLOADS_DIR } from '../config/paths.js';

const AUDIO_DIR = AUDIO_UPLOADS_DIR;
if (!fs.existsSync(AUDIO_DIR)) {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

// Offline/fallback phrase & token lexicon for Telugu and Hindi civic grievances
const LEXICON_TO_EN = {
  te: [
    ['రోడ్డు గుంతలు', 'road potholes'],
    ['రోడ్డు గుంత', 'road pothole'],
    ['గుంతలు', 'potholes'],
    ['గుంత', 'pothole'],
    ['పాడైంది', 'is damaged'],
    ['దెబ్బతిన్న రోడ్డు', 'damaged road'],
    ['రోడ్డు', 'road'],
    ['వీధి దీపం', 'streetlight'],
    ['వీధి దీపాలు', 'streetlights'],
    ['స్ట్రీట్ లైట్', 'streetlight'],
    ['వెలగడం లేదు', 'not working'],
    ['చీకటి', 'dark'],
    ['చెత్తకుప్ప', 'garbage pile'],
    ['చెత్త', 'garbage'],
    ['డ్రైనేజీ', 'drainage'],
    ['కాలువ', 'drain'],
    ['మూసుకుపోయింది', 'is blocked'],
    ['నీటి లీకేజీ', 'water leakage'],
    ['పైపు పగిలింది', 'pipe burst'],
    ['నీరు నిలిచిపోతోంది', 'water is stagnating'],
    ['నీరు కారుతోంది', 'water is leaking'],
    ['నీరు రావడం లేదు', 'no water supply'],
    ['నీరు', 'water'],
    ['మా వీధిలో', 'in our street'],
    ['వీధిలో', 'in the street'],
    ['పాఠశాల', 'school'],
    ['ఆసుపత్రి', 'hospital'],
    ['ప్రమాదం', 'accident hazard'],
    ['ఉన్నాయి', 'are present'],
    ['ఉంది', 'is present'],
  ],
  hi: [
    ['सड़क में गड्ढा', 'pothole in the road'],
    ['गड्ढे', 'potholes'],
    ['गड्ढा', 'pothole'],
    ['टूटी सड़क', 'damaged road'],
    ['खराब सड़क', 'damaged road'],
    ['सड़क', 'road'],
    ['स्ट्रीट लाइट', 'streetlight'],
    ['बत्ती', 'light'],
    ['अंधेरा', 'dark'],
    ['कचरे का ढेर', 'garbage pile'],
    ['कचरा', 'garbage'],
    ['कूड़ा', 'trash'],
    ['गंदगी', 'sanitation issue'],
    ['नाली', 'drain'],
    ['सीवर', 'sewer'],
    ['जलभराव', 'waterlogging'],
    ['पानी का रिसाव', 'water leakage'],
    ['पाइप लीक', 'pipe leak'],
    ['पाइप फूट', 'pipe burst'],
    ['पानी नहीं आ रहा', 'no water supply'],
    ['पानी बह रहा', 'water is flowing'],
    ['पानी', 'water'],
    ['हमारे मोहल्ले में', 'in our locality'],
    ['मोहल्ले में', 'in the locality'],
    ['स्कूल', 'school'],
    ['अस्पताल', 'hospital'],
    ['खतरनाक', 'dangerous'],
    ['है', 'is present'],
    ['हैं', 'are present'],
  ],
};

export async function storeVoiceAudio(file) {
  if (!file || !file.buffer) return null;
  const extMap = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/wave': 'wav',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
  };
  const ext = extMap[file.mimetype] || 'webm';
  const filename = `cfx-voice-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  const target = path.join(AUDIO_DIR, filename);
  await fs.promises.writeFile(target, file.buffer);
  return {
    audioUrl: `/uploads/audio/${filename}`,
    mimeType: file.mimetype || 'audio/webm',
    sizeBytes: file.buffer.length,
  };
}

/**
 * Translates citizen grievance text from any supported language into English (admin language),
 * preserving original text. Uses Gemini when GEMINI_API_KEY is configured, otherwise deterministic lexicon.
 */
export async function translateTextToEnglish({ text = '', sourceLanguage = 'auto' }) {
  const clean = String(text || '').trim();
  if (!clean) {
    return {
      originalText: '',
      originalLanguage: sourceLanguage === 'auto' ? 'en' : sourceLanguage,
      translatedEnglishText: '',
      provider: 'empty',
    };
  }

  const detected = sourceLanguage === 'auto' ? detectLanguage(clean) : sourceLanguage;
  if (detected === 'en' && !/[\u0C00-\u0C7F\u0900-\u097F]/.test(clean)) {
    return {
      originalText: clean,
      originalLanguage: 'en',
      translatedEnglishText: clean,
      provider: 'passthrough',
    };
  }

  const translateModel = getGeminiModel();
  if (translateModel) {
    try {
      const prompt = `Translate this citizen civic complaint from language "${detected}" to clear natural English for municipal officers.
Return ONLY the English translation text (no quotes, no preamble):
"${clean}"`;
      const result = await translateModel.generateContent(prompt);
      const translated = result.response.text().trim();
      if (translated) {
        return {
          originalText: clean,
          originalLanguage: detected,
          translatedEnglishText: translated,
          provider: 'gemini_translate',
        };
      }
    } catch (err) {
      console.warn('[Translate] Gemini translate fallback:', err.message);
    }
  }

  // Deterministic lexicon translation fallback for Telugu & Hindi
  let working = clean;
  const pairs = LEXICON_TO_EN[detected] || [...LEXICON_TO_EN.te, ...LEXICON_TO_EN.hi];
  const matchedTerms = [];
  for (const [nativePhrase, enPhrase] of pairs) {
    if (working.includes(nativePhrase)) {
      matchedTerms.push(enPhrase);
      working = working.split(nativePhrase).join(` ${enPhrase} `);
    }
  }

  // Clean residual native script fragments while preserving recognizable English/numbers
  const asciiOnly = working.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  const translatedEnglishText =
    matchedTerms.length > 0
      ? `${asciiOnly || matchedTerms.join(', ')} [Auto-translated from ${detected.toUpperCase()}]`
      : `Civic complaint reported in ${detected.toUpperCase()}: "${clean}"`;

  return {
    originalText: clean,
    originalLanguage: detected,
    translatedEnglishText,
    provider: 'lexicon_fallback',
  };
}

/**
 * Processes voice recording + optional browser transcript:
 * 1. Stores audio recording
 * 2. Transcribes audio via Gemini STT if transcript not supplied and GEMINI_API_KEY is set
 * 3. Translates to English admin language while preserving original text
 * 4. Runs AI triage to auto-fill category, title, description & priority
 */
export async function processVoiceComplaintIntake({
  audioFile = null,
  transcript = '',
  language = 'auto',
  durationSeconds = null,
}) {
  let storedAudio = null;
  if (audioFile) {
    storedAudio = await storeVoiceAudio(audioFile);
  }

  let finalTranscript = String(transcript || '').trim();
  let sttProvider = finalTranscript ? 'web_speech_api' : 'none';

  const sttModel = !finalTranscript && audioFile?.buffer ? getGeminiModel() : null;
  if (sttModel) {
    try {
      const prompt = `Transcribe this citizen voice recording accurately in its spoken language (${
        language === 'auto' ? 'auto-detect English/Telugu/Hindi' : language
      }). Return ONLY the transcript text.`;
      const res = await sttModel.generateContent([
        prompt,
        { inlineData: { data: audioFile.buffer.toString('base64'), mimeType: audioFile.mimetype || 'audio/webm' } },
      ]);
      finalTranscript = res.response.text().trim();
      sttProvider = 'gemini_stt';
    } catch (err) {
      console.warn('[VoiceSTT] Gemini STT failed:', err.message);
    }
  }

  const trans = await translateTextToEnglish({
    text: finalTranscript,
    sourceLanguage: language,
  });

  const ai = await analyzeComplaintWithAI({
    text: trans.translatedEnglishText || finalTranscript,
    title: '',
  });

  const translatedTitle =
    ai.generatedTitle ||
    `${ai.suggestedCategory} reported (${trans.originalLanguage.toUpperCase()})`;

  return {
    hasVoiceRecording: Boolean(storedAudio),
    audioUrl: storedAudio?.audioUrl || '',
    audioMimeType: storedAudio?.mimeType || '',
    durationSeconds: durationSeconds !== null ? Number(durationSeconds) : null,
    sttProvider,
    originalLanguage: trans.originalLanguage,
    originalText: trans.originalText,
    translatedEnglishText: trans.translatedEnglishText,
    translatedTitle,
    suggestedCategory: ai.suggestedCategory,
    suggestedPriority: ai.suggestedPriority,
    isEmergency: ai.isEmergency || false,
    priorityReasoning: ai.priorityReasoning || '',
    suggestedDescription: trans.translatedEnglishText || ai.generatedDescription,
    explanation: ai.explanation,
    translationProvider: trans.provider,
  };
}

/**
 * Builds localized title & message maps (en, te, hi) for notifications based on type & complaint code.
 */
export function buildLocalizedNotifications({ type = 'system', complaintCode = '', title = '', message = '' }) {
  const code = complaintCode || '';
  const presets = {
    complaint_submitted: {
      te: { title: `ఫిర్యాదు నమోదైంది (${code})`, message: `మీ ఫిర్యాదు ${code} విజయవంతంగా నమోదు చేయబడింది.` },
      hi: { title: `शिकायत दर्ज हो गई (${code})`, message: `आपकी शिकायत ${code} सफलतापूर्वक दर्ज कर ली गई है।` },
    },
    worker_assigned: {
      te: { title: `సిబ్బందిని కేటాయించారు (${code})`, message: `మీ ఫిర్యాదు ${code} పరిష్కారానికి క్షేత్ర స్థాయి సిబ్బందిని నియమించారు.` },
      hi: { title: `कर्मचारी नियुक्त (${code})`, message: `आपकी शिकायत ${code} के समाधान के लिए फील्ड कर्मी को सौंपा गया है।` },
    },
    status_updated: {
      te: { title: `ఫిర్యాదు స్థితి నవీకరించబడింది (${code})`, message: `ఫిర్యాదు ${code} తాజా స్థితి నవీకరించబడింది.` },
      hi: { title: `शिकायत स्थिति अपडेट (${code})`, message: `शिकायत ${code} की स्थिति अपडेट कर दी गई है।` },
    },
    resolution_uploaded: {
      te: { title: `సమస్య పరిష్కరించబడింది (${code})`, message: `ఫిర్యాదు ${code} మరమ్మతు పూర్తయింది. దయచేసి నిర్ధారించండి.` },
      hi: { title: `समस्या का समाधान हो गया (${code})`, message: `शिकायत ${code} की मरम्मत पूरी हो गई है। कृपया सत्यापित करें।` },
    },
    citizen_verified: {
      te: { title: `పరిష్కారం ధృవీకరించబడింది (${code})`, message: `పౌరుడు ఫిర్యాదు ${code} పరిష్కారాన్ని ధృవీకరించారు.` },
      hi: { title: `समाधान सत्यापित (${code})`, message: `नागरिक ने शिकायत ${code} के समाधान को सत्यापित किया है।` },
    },
    escalation: {
      te: { title: `అత్యవసర / SLA ఎస్కలేషన్ (${code})`, message: `ఫిర్యాదు ${code} పైస్థాయి అధికారులకు పంపబడింది.` },
      hi: { title: `तत्काल / SLA एस्केलेशन (${code})`, message: `शिकायत ${code} को उच्च अधिकारी के पास भेजा गया है।` },
    },
  };

  const p = presets[type] || {};
  return {
    en: { title, message },
    te: p.te || { title, message },
    hi: p.hi || { title, message },
  };
}

export function localizeComplaintView(complaint, lang = 'en') {
  if (!complaint) return complaint;
  return {
    ...complaint,
    localizedStatus: localizeStatus(complaint.status, lang),
    localizedPriority: localizePriority(complaint.priority, lang),
    localizedCategory: localizeCategory(complaint.category, lang),
    statusHistory: Array.isArray(complaint.statusHistory)
      ? complaint.statusHistory.map((h) => ({
          ...h,
          localizedToStatus: localizeStatus(h.toStatus, lang),
          localizedFromStatus: h.fromStatus ? localizeStatus(h.fromStatus, lang) : null,
        }))
      : [],
  };
}

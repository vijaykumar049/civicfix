import express from 'express';
import multer from 'multer';
import { optionalAuthenticate } from '../middleware/auth.js';
import { analyzeComplaintWithAI, findPotentialDuplicates, generateCivicBotReply } from '../services/aiService.js';
import { analyzeImageAuthenticity } from '../services/imageVerificationService.js';
import { SUPPORTED_LANGUAGES } from '../config/languages.js';
import { processVoiceComplaintIntake, translateTextToEnglish } from '../services/multilingualService.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 2 },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (String(file.mimetype || '').startsWith('audio/')) cb(null, true);
    else cb(new Error('Only audio files are permitted for voice complaints.'));
  },
});

// Extensible supported languages registry
router.get('/languages', (_req, res) => {
  res.json({ languages: SUPPORTED_LANGUAGES });
});

// Voice-based multilingual intake: stores audio, transcribes/translates to English, auto-fills category & description
router.post('/voice-intake', optionalAuthenticate, audioUpload.single('audio'), async (req, res, next) => {
  try {
    const { transcript = '', language = 'auto', durationSeconds = null } = req.body;
    if (!req.file && !String(transcript).trim()) {
      return res.status(400).json({ error: 'Please record voice audio or provide a transcript.' });
    }
    const result = await processVoiceComplaintIntake({
      audioFile: req.file || null,
      transcript,
      language,
      durationSeconds: durationSeconds !== null && durationSeconds !== '' ? Number(durationSeconds) : null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Text translation helper (translates native complaint text to English admin language)
router.post('/translate', optionalAuthenticate, async (req, res, next) => {
  try {
    const { text = '', sourceLanguage = 'auto' } = req.body;
    const translated = await translateTextToEnglish({ text, sourceLanguage });
    res.json(translated);
  } catch (err) {
    next(err);
  }
});

// Analyze uploaded photo + description + location (advisory AI)
router.post('/analyze', optionalAuthenticate, upload.array('images', 2), async (req, res, next) => {
  try {
    const { text = '', title = '', categoryHint = '', lat, lng, address = '' } = req.body;
    const filenames = (req.files || []).map((f) => f.originalname);
    const imageBuffers = (req.files || []).map((f) => ({ buffer: f.buffer, mimetype: f.mimetype }));

    const result = await analyzeComplaintWithAI({
      text,
      title,
      categoryHint,
      imageFilenames: filenames,
      imageBuffers,
      lat: lat !== undefined && lat !== '' ? Number(lat) : undefined,
      lng: lng !== undefined && lng !== '' ? Number(lng) : undefined,
      address,
      userId: req.user?._id || null,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Check duplicates standalone
router.post('/duplicates', optionalAuthenticate, async (req, res, next) => {
  try {
    const { title = '', description = '', category = '', lat, lng } = req.body;
    const duplicates = await findPotentialDuplicates({
      title,
      description,
      category,
      lat: lat !== undefined ? Number(lat) : undefined,
      lng: lng !== undefined ? Number(lng) : undefined,
    });
    res.json({ potentialDuplicates: duplicates });
  } catch (err) {
    next(err);
  }
});

// Standalone AI Fake / AI-Generated Image & Authenticity Verification endpoint
router.post('/verify-image', optionalAuthenticate, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an image to verify.' });
    }
    const { category = '', description = '' } = req.body;
    const verification = await analyzeImageAuthenticity({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      filename: req.file.originalname || '',
      category,
      description,
    });
    res.json(verification);
  } catch (err) {
    next(err);
  }
});

// CivicBot multilingual assistant
router.post('/civicbot', optionalAuthenticate, async (req, res, next) => {
  try {
    const { message = '', language = 'auto', history = [] } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Please enter a message for CivicBot.' });
    }
    const response = await generateCivicBotReply({
      user: req.user,
      message: String(message),
      language,
      history: Array.isArray(history) ? history : [],
    });
    res.json(response);
  } catch (err) {
    next(err);
  }
});

export default router;

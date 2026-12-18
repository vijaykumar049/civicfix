import { generateWithGeminiFallback, getGeminiModel } from '../config/gemini.js';
import { AIAnalysis, Complaint, Department } from '../models/index.js';
import { COMPLAINT_CATEGORIES } from '../models/Complaint.js';
import { analyzeImageAuthenticity } from './imageVerificationService.js';
import { detectEmergencyPriority } from './emergencyPriorityService.js';

const CATEGORY_RULES = [
  {
    category: 'Potholes',
    departmentCode: 'ROADS',
    keywords: [
      'pothole', 'potholes', 'crater', 'pit on road', 'road hole', 'wheel stuck',
      'గుంత', 'గుంతలు', 'రోడ్డు గుంత', 'గడ్డ',
      'गड्ढा', 'गड्ढे', 'सड़क में गड्ढा',
    ],
    defaultPriority: 'High',
  },
  {
    category: 'Damaged roads',
    departmentCode: 'ROADS',
    keywords: [
      'damaged road', 'broken road', 'road crack', 'asphalt', 'tar peeled', 'uneven road', 'highway damage',
      'రోడ్డు పాడైంది', 'దెబ్బతిన్న రోడ్డు', 'రహదారి',
      'टूटी सड़क', 'खराब सड़क', 'सड़क टूटी',
    ],
    defaultPriority: 'High',
  },
  {
    category: 'Garbage accumulation',
    departmentCode: 'SANITATION',
    keywords: [
      'garbage', 'trash', 'waste', 'rubbish', 'dump', 'litter', 'plastic pile', 'dustbin overflow', 'foul smell',
      'చెత్త', 'చెత్తకుప్ప', 'చెత్త పోగు', 'వ్యర్థాలు',
      'कचरा', 'कूड़ा', 'गंदगी', 'कचरे का ढेर',
    ],
    defaultPriority: 'Medium',
  },
  {
    category: 'Drainage blockages',
    departmentCode: 'DRAINAGE',
    keywords: [
      'drain', 'drainage', 'sewer', 'manhole', 'gutter', 'clogged', 'overflowing drain', 'waterlogging', 'stormwater',
      'డ్రైనేజీ', 'మురుగు', 'కాలువ', 'మూసుకుపోయింది', 'మ్యాన్‌హోల్',
      'नाली', 'सीवर', 'जलभराव', 'ड्रेनेज', 'मैनहोल',
    ],
    defaultPriority: 'High',
  },
  {
    category: 'Water leakage',
    departmentCode: 'WATER',
    keywords: [
      'water leak', 'pipe burst', 'leaking pipe', 'pipeline leak', 'tap broken', 'water wastage',
      'నీటి లీకేజీ', 'పైపు పగిలింది', 'నీరు కారుతోంది',
      'पानी का रिसाव', 'पाइप लीक', 'पाइप फूट', 'पानी बह रहा',
    ],
    defaultPriority: 'High',
  },
  {
    category: 'Water supply problems',
    departmentCode: 'WATER',
    keywords: [
      'no water', 'water supply', 'low pressure', 'contaminated water', 'dirty drinking water', 'tap dry', 'irregular water',
      'నీటి సరఫరా', 'తాగునీరు', 'నీరు రావడం లేదు', 'మురికి నీరు',
      'पानी की सप्लाई', 'पानी नहीं आ रहा', 'गंदा पानी', 'पेयजल',
    ],
    defaultPriority: 'High',
  },
  {
    category: 'Damaged streetlights',
    departmentCode: 'ELECTRICAL',
    keywords: [
      'streetlight', 'street light', 'lamp post', 'dark street', 'bulb fused', 'pole light', 'no light',
      'వీధి దీపం', 'స్ట్రీట్ లైట్', 'చీకటి', 'లైట్ వెలగడం లేదు',
      'स्ट्रीट लाइट', 'सड़क की बत्ती', 'अंधेरा', 'खंभे की लाइट',
    ],
    defaultPriority: 'Medium',
  },
  {
    category: 'Public sanitation',
    departmentCode: 'SANITATION',
    keywords: [
      'public toilet', 'washroom', 'urinal', 'sanitation', 'hygiene', 'mosquito', 'stagnant', 'open defecation',
      'పబ్లిక్ టాయిలెట్', 'శుభ్రత', 'పారిశుధ్యం', 'దోమలు',
      'सार्वजनिक शौचालय', 'स्वच्छता', 'मच्छर', 'बदबू',
    ],
    defaultPriority: 'Medium',
  },
  {
    category: 'Damaged footpaths',
    departmentCode: 'ROADS',
    keywords: [
      'footpath', 'sidewalk', 'pavement', 'pedestrian', 'broken tiles', 'walkway', 'curb',
      'ఫుట్‌పాత్', 'నడకదారి', 'పేవ్‌మెంట్',
      'फुटपाथ', 'पैदल पथ', 'टूटी पटरी',
    ],
    defaultPriority: 'Medium',
  },
  {
    category: 'Public infrastructure damage',
    departmentCode: 'INFRA',
    keywords: [
      'bus shelter', 'park bench', 'railing', 'bridge', 'culvert', 'traffic signal', 'signboard', 'boundary wall', 'government school',
      'బస్ షెల్టర్', 'పార్క్', 'ట్రాఫిక్ సిగ్నల్', 'వంతెన', 'ప్రజా ఆస్తి',
      'बस शेल्टर', 'पार्क', 'ट्रैफिक सिग्नल', 'पुल', 'सार्वजनिक संपत्ति',
    ],
    defaultPriority: 'High',
  },
];

const CRITICAL_KEYWORDS = [
  'accident', 'hospital', 'school', 'live wire', 'electric shock', 'open manhole', 'flood',
  'emergency', 'collapse', 'fallen tree', 'ambulance', 'severe', 'urgent', 'dangerous', 'children',
  'ప్రమాదం', 'ఆసుపత్రి', 'పాఠశాల', 'అత్యవసరం', 'ప్రమాదకరం',
  'दुर्घटना', 'अस्पताल', 'स्कूल', 'खतरनाक', 'आपातकाल', 'गंभीर',
];

const LOW_KEYWORDS = ['minor', 'small', 'cosmetic', 'paint', 'faded', 'చిన్న', 'छोटा'];

export function detectLanguage(text = '') {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te'; // Telugu Unicode block
  if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Devanagari Unicode block
  return 'en';
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function tokenize(str = '') {
  return new Set(
    str
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function jaccardSimilarity(textA, textB) {
  const a = tokenize(textA);
  const b = tokenize(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export async function findPotentialDuplicates({
  title = '',
  description = '',
  category = '',
  lat,
  lng,
  excludeComplaintId = null,
}) {
  const query = {
    status: { $nin: ['Citizen Verified'] },
    'validationResult.status': { $in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] },
  };
  if (excludeComplaintId) {
    query._id = { $ne: excludeComplaintId };
  }

  const candidates = await Complaint.find(query)
    .select('complaintId title description category status location address wardName createdAt isResidentialPrivacyProtected')
    .limit(120)
    .lean();

  const inputText = `${title} ${description}`.trim();
  const matches = [];

  for (const item of candidates) {
    const [cLng, cLat] = item.location?.coordinates || [0, 0];
    const hasCoords = typeof lat === 'number' && typeof lng === 'number' && cLat && cLng;
    const distanceMeters = hasCoords ? Math.round(haversineMeters(lat, lng, cLat, cLng)) : null;

    const textSim = jaccardSimilarity(inputText, `${item.title} ${item.description}`);
    const sameCategory = category && item.category === category ? 0.25 : 0;
    const geoBonus =
      distanceMeters !== null
        ? distanceMeters <= 100
          ? 0.45
          : distanceMeters <= 300
          ? 0.3
          : distanceMeters <= 600
          ? 0.15
          : 0
        : 0;

    const score = Math.min(0.98, Number((textSim * 0.55 + sameCategory + geoBonus).toFixed(2)));

    if ((distanceMeters !== null && distanceMeters <= 450 && (sameCategory > 0 || textSim > 0.12)) || score >= 0.45) {
      matches.push({
        complaintObjectId: item._id,
        complaintCode: item.complaintId,
        title: item.title,
        category: item.category,
        address: item.isResidentialPrivacyProtected ? item.wardName : item.address,
        distanceMeters: distanceMeters ?? 0,
        similarityScore: score,
        status: item.status,
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 5);
}

function buildGeneratedText(category, rawText, lang, address) {
  const locationLabel = address ? ` near ${address}` : '';
  if (rawText && rawText.trim().length >= 20) {
    const clean = rawText.trim();
    return {
      generatedTitle:
        clean.length > 72 ? `${category} reported${locationLabel}` : clean.charAt(0).toUpperCase() + clean.slice(1),
      generatedDescription: clean,
    };
  }

  const templates = {
    en: {
      title: `${category} issue${locationLabel}`,
      desc: `Citizen reported ${category.toLowerCase()}${locationLabel}. Field inspection requested to verify severity and schedule maintenance.`,
    },
    te: {
      title: `${category} సమస్య${locationLabel}`,
      desc: `పౌరులు ${category} సమస్యను${locationLabel} వద్ద నివేదించారు. పరిశీలించి తగిన చర్య తీసుకోవాలని అభ్యర్థించబడింది.`,
    },
    hi: {
      title: `${category} की समस्या${locationLabel}`,
      desc: `नागरिक ने${locationLabel} के पास ${category} की समस्या दर्ज की है। निरीक्षण और सुधार के लिए अनुरोध किया गया है।`,
    },
  };
  const t = templates[lang] || templates.en;
  return { generatedTitle: t.title, generatedDescription: t.desc };
}

export async function analyzeComplaintWithAI({
  text = '',
  title = '',
  categoryHint = '',
  imageFilenames = [],
  imageBuffers = [],
  lat,
  lng,
  address = '',
  userId = null,
}) {
  const combined = `${title} ${text} ${imageFilenames.join(' ')}`.trim();
  const detectedLanguage = detectLanguage(`${title} ${text}`);

  const departments = await Department.find({ isActive: true }).lean();
  const deptByCode = Object.fromEntries(departments.map((d) => [d.code, d]));

  let suggestedCategory = COMPLAINT_CATEGORIES.includes(categoryHint) ? categoryHint : 'Other civic issues';
  let suggestedDepartmentCode = 'GENERAL';
  let suggestedPriority = 'Medium';
  let confidenceScore = 0.68;
  let explanation = '';
  let provider = 'civicfix_local_nlp';
  let generatedTitle = title;
  let generatedDescription = text;

  // Optional live Gemini API analysis if GEMINI_API_KEY is configured
  const model = getGeminiModel();
  if (model) {
    try {
      const prompt = `You are an advisory civic complaint triage assistant for Indian municipalities.
Analyze the complaint text/image and return strict JSON ONLY with keys:
"category" (one of: ${COMPLAINT_CATEGORIES.join(', ')}),
"priority" (one of: Low, Medium, High, Critical),
"departmentCode" (one of: ROADS, SANITATION, DRAINAGE, WATER, ELECTRICAL, INFRA, GENERAL),
"generatedTitle" (max 80 chars, concise),
"generatedDescription" (max 250 chars, factual),
"confidence" (number 0.5-0.98),
"explanation" (1 sentence explaining why, clearly advisory).
Input text (${detectedLanguage}): "${combined}"
Address: "${address}"`;

      const parts = [prompt];
      for (const img of imageBuffers.slice(0, 2)) {
        if (img?.buffer && img?.mimetype) {
          parts.push({
            inlineData: {
              data: img.buffer.toString('base64'),
              mimeType: img.mimetype,
            },
          });
        }
      }
      const result = await model.generateContent(parts);
      const raw = result.response.text().replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(raw);
      if (COMPLAINT_CATEGORIES.includes(parsed.category)) suggestedCategory = parsed.category;
      if (['Low', 'Medium', 'High', 'Critical'].includes(parsed.priority)) suggestedPriority = parsed.priority;
      if (parsed.departmentCode) suggestedDepartmentCode = parsed.departmentCode;
      if (parsed.generatedTitle) generatedTitle = parsed.generatedTitle;
      if (parsed.generatedDescription) generatedDescription = parsed.generatedDescription;
      if (typeof parsed.confidence === 'number') confidenceScore = Math.min(0.98, Math.max(0.5, parsed.confidence));
      if (parsed.explanation) explanation = parsed.explanation;
      provider = 'gemini';
    } catch (err) {
      console.warn('[AI] Gemini API fallback to local NLP engine:', err.message);
    }
  }

  // Deterministic multilingual NLP classification when Gemini isn't active or as verification
  if (provider === 'civicfix_local_nlp') {
    const lower = combined.toLowerCase();
    let bestMatch = null;
    let bestHits = 0;

    for (const rule of CATEGORY_RULES) {
      const hits = rule.keywords.filter((kw) => lower.includes(kw.toLowerCase())).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestMatch = rule;
      }
    }

    if (bestMatch) {
      suggestedCategory = bestMatch.category;
      suggestedDepartmentCode = bestMatch.departmentCode;
      suggestedPriority = bestMatch.defaultPriority;
      confidenceScore = Math.min(0.95, Number((0.74 + bestHits * 0.06).toFixed(2)));
      explanation = `Advisory prediction: Matched ${bestHits} domain signal(s) in ${detectedLanguage.toUpperCase()} input pointing to "${suggestedCategory}" (${suggestedDepartmentCode}).`;
    } else if (COMPLAINT_CATEGORIES.includes(categoryHint)) {
      const hintRule = CATEGORY_RULES.find((r) => r.category === categoryHint);
      suggestedCategory = categoryHint;
      suggestedDepartmentCode = hintRule?.departmentCode || 'GENERAL';
      suggestedPriority = hintRule?.defaultPriority || 'Medium';
      confidenceScore = 0.72;
      explanation = `Advisory prediction: Based on selected category "${categoryHint}" and uploaded context. You may adjust category or priority before submitting.`;
    } else {
      confidenceScore = 0.61;
      explanation =
        'Advisory prediction: General civic description detected with no strong single-category keyword match. Please verify category before submission.';
    }

    if (CRITICAL_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase()))) {
      suggestedPriority = 'Critical';
      confidenceScore = Math.min(0.96, Number((confidenceScore + 0.05).toFixed(2)));
      explanation += ' Elevated to Critical due to public-safety/sensitive-zone keywords.';
    } else if (LOW_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase()))) {
      suggestedPriority = 'Low';
    }

    const gen = buildGeneratedText(suggestedCategory, text, detectedLanguage, address);
    if (!generatedTitle) generatedTitle = gen.generatedTitle;
    if (!generatedDescription) generatedDescription = gen.generatedDescription;
  }

  const potentialDuplicates = await findPotentialDuplicates({
    title: generatedTitle,
    description: generatedDescription,
    category: suggestedCategory,
    lat: typeof lat === 'number' ? lat : undefined,
    lng: typeof lng === 'number' ? lng : undefined,
  });

  let imageVerification = null;
  if (imageBuffers.length > 0 && imageBuffers[0]?.buffer) {
    imageVerification = await analyzeImageAuthenticity({
      buffer: imageBuffers[0].buffer,
      mimeType: imageBuffers[0].mimetype,
      filename: imageFilenames[0] || '',
      category: suggestedCategory,
      description: generatedDescription,
    });
  }

  const emergencyEval = await detectEmergencyPriority({
    title: generatedTitle,
    description: generatedDescription,
    category: suggestedCategory,
    imageBuffers,
  });
  if (emergencyEval.isEmergency) {
    suggestedPriority = 'Emergency';
    confidenceScore = Math.min(0.98, Number((confidenceScore + 0.06).toFixed(2)));
  }

  const dept = deptByCode[suggestedDepartmentCode] || deptByCode.GENERAL || departments[0];

  const analysisDoc = await AIAnalysis.create({
    requestedBy: userId,
    inputText: combined.slice(0, 1500),
    detectedLanguage,
    suggestedCategory,
    suggestedPriority,
    suggestedDepartmentCode: dept?.code || suggestedDepartmentCode,
    suggestedDepartmentName: dept?.name || 'General Municipal Grievances',
    generatedTitle,
    generatedDescription,
    confidenceScore,
    explanation,
    potentialDuplicates,
    provider,
    isAdvisoryOnly: true,
  });

  return {
    analysisId: analysisDoc._id,
    detectedLanguage,
    suggestedCategory,
    suggestedPriority,
    isEmergency: emergencyEval.isEmergency,
    priorityReasoning: emergencyEval.reasoning,
    prioritySignals: emergencyEval.signals,
    suggestedDepartmentId: dept?._id || null,
    suggestedDepartmentCode: dept?.code || suggestedDepartmentCode,
    suggestedDepartmentName: dept?.name || 'General Municipal Grievances',
    generatedTitle,
    generatedDescription,
    confidenceScore,
    explanation,
    potentialDuplicates,
    imageVerification,
    provider,
    isAdvisoryOnly: true,
    disclaimer:
      'AI suggestions are advisory only. Citizens and authorized municipal officers can override category, priority, and department routing.',
  };
}

const CIVICBOT_ROUTE_MAP = {
  '/report': 'Report an Issue',
  '/track': 'Track Complaint',
  '/map': 'Live Map',
  '/community': 'Community',
  '/dashboard': 'Dashboard',
};

function inferSuggestedActions(message = '', reply = '') {
  const text = `${message} ${reply}`.toLowerCase();
  const actions = [];
  if (/report|submit|pothole|drain|garbage|water|streetlight|road|footpath|sanitation|ఫిర్యాదు|నమోదు|शिकायत|दर्ज/.test(text)) {
    actions.push({ label: CIVICBOT_ROUTE_MAP['/report'], path: '/report' });
  }
  if (/track|status|cfx-|timeline|స్థితి|ట్రాక్|स्थिति|जांच/.test(text)) {
    actions.push({ label: CIVICBOT_ROUTE_MAP['/track'], path: '/track' });
  }
  if (/live map|nearby|heatmap|మ్యాప్|नक्शा/.test(text)) {
    actions.push({ label: CIVICBOT_ROUTE_MAP['/map'], path: '/map' });
  }
  return actions.slice(0, 2);
}

export async function generateCivicBotReply({ message = '', language = 'auto', user, history = [] }) {
  const trimmed = message.trim();
  const lang = language === 'auto' ? detectLanguage(trimmed) : language;
  const lower = trimmed.toLowerCase();

  // Check if user pasted a complaint tracking ID like CFX-AP-2026-0001
  const idMatch = trimmed.match(/CFX-[A-Z0-9-]+/i);
  if (idMatch) {
    const code = idMatch[0].toUpperCase();
    const complaint = await Complaint.findOne({ complaintId: code, ...(user?.role === 'admin' ? {} : { $or: [ { citizenId: user?._id }, { 'validationResult.status': { $in: ['AUTO_APPROVED','MANUALLY_APPROVED'] } } ] }) })
      .populate('departmentId', 'name')
      .lean();

    if (!complaint) {
      const notFound = {
        en: `I checked the database for tracking ID **${code}**, and no matching complaint was found. Please verify the ID or open the Track Complaint page.`,
        te: `నేను **${code}** ట్రాకింగ్ ID కోసం వెతికాను, కానీ ఎలాంటి ఫిర్యాదు కనుగొనబడలేదు. దయచేసి ID ని సరిచూసుకోండి.`,
        hi: `मैंने ट्रैकिंग आईडी **${code}** की जांच की, लेकिन कोई शिकायत नहीं मिली। कृपया आईडी दोबारा जांचें।`,
      };
      return {
        reply: notFound[lang] || notFound.en,
        language: lang,
        provider: 'database',
        suggestedActions: [
          { label: 'Track Complaint', path: '/track' },
          { label: 'Report New Issue', path: '/report' },
        ],
      };
    }

    const demoTag = complaint.isDemoData ? ' (Demo record)' : '';
    const statusText = {
      en: `Complaint **${complaint.complaintId}**${demoTag}: "${complaint.title}"\n• **Status:** ${complaint.status}\n• **Priority:** ${complaint.priority}\n• **Department:** ${complaint.departmentId?.name || 'Pending routing'}\n• **Ward/City:** ${complaint.wardName}, ${complaint.city}`,
      te: `ఫిర్యాదు **${complaint.complaintId}**${demoTag}: "${complaint.title}"\n• **స్థితి:** ${complaint.status}\n• **ప్రాధాన్యత:** ${complaint.priority}\n• **విభాగం:** ${complaint.departmentId?.name || 'పెండింగ్‌లో ఉంది'}`,
      hi: `शिकायत **${complaint.complaintId}**${demoTag}: "${complaint.title}"\n• **स्थिति:** ${complaint.status}\n• **प्राथमिकता:** ${complaint.priority}\n• **विभाग:** ${complaint.departmentId?.name || 'आवंटन लंबित'}`,
    };
    return {
      reply: statusText[lang] || statusText.en,
      language: lang,
      provider: 'database',
      complaintFound: {
        complaintId: complaint.complaintId,
        status: complaint.status,
      },
      suggestedActions: [{ label: 'Open Full Timeline', path: `/track/${complaint.complaintId}` }],
    };
  }

  // Full Gemini AI assistant: answers ANY user question naturally, plus knows CivicFix features
  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const depts = await Department.find().select('name code categories').lean();
      const deptSummary = depts
        .map((d) => `${d.code} (${d.name}): ${(d.categories || []).join(', ')}`)
        .join('; ');
      const targetLangLabel =
        language === 'auto'
          ? 'the same language as the user message (English, Telugu, Hindi, or whatever language they wrote in)'
          : lang === 'te'
          ? 'Telugu (తెలుగు)'
          : lang === 'hi'
          ? 'Hindi (हिन्दी)'
          : 'English';

      const systemInstruction = `You are CivicBot, a friendly, capable Gemini AI assistant built into the CivicFix app.
Answer ANY question the user asks clearly, accurately, and helpfully — just like Gemini AI (general knowledge, everyday questions, science, technology, coding, writing, safety advice, local information, or municipal civic issues).
Reply in ${targetLangLabel}.

When the user asks specifically about CivicFix, use these accurate details (and never fabricate a CFX-... complaint status):
- CivicFix categories (11): ${COMPLAINT_CATEGORIES.join(', ')}.
- Municipal departments: ${deptSummary || 'Roads, Sanitation, Drainage, Water, Electrical, Infrastructure, General'}.
- Reporting flow: Open Report an issue (/report), select category and describe the issue, grant live GPS location, capture one live camera photo, accept consent, and submit for a tracking ID (CFX-...).
- Tracking flow: Open Track Complaint (/track) or paste a CFX-... ID here. Stages: Submitted -> Under Review -> Assigned -> In Progress -> Resolved -> Citizen Verified.`;

      const contents = [];
      if (Array.isArray(history)) {
        for (const h of history.slice(-8)) {
          if (!h || typeof h.text !== 'string' || !h.text.trim()) continue;
          const role = h.role === 'user' ? 'user' : 'model';
          if (contents.length === 0 && role !== 'user') continue;
          if (contents.length > 0 && contents[contents.length - 1].role === role) continue;
          contents.push({ role, parts: [{ text: h.text.trim().slice(0, 1200) }] });
        }
      }
      if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
        contents.pop();
      }
      contents.push({ role: 'user', parts: [{ text: trimmed.slice(0, 2000) }] });

      const res = await generateWithGeminiFallback(
        { contents },
        { systemInstruction }
      );
      const replyText = res?.response?.text()?.trim() || '';
      if (replyText) {
        return {
          reply: replyText,
          language: lang,
          provider: 'gemini',
          suggestedActions: inferSuggestedActions(trimmed, replyText),
        };
      }
    } catch (err) {
      console.warn('[CivicBot] Gemini fallback to deterministic replies:', err.message);
    }
  }

  // Category / department guidance
  const hasReportIntent = /report|submit|register|how to|ఫిర్యాదు|నమోదు|शिकायत|दर्ज/.test(lower);
  const hasStatusIntent = /status|track|where is|check|స్థితి|ట్రాక్|स्थिति|जांच/.test(lower);
  const hasCategoryIntent = /category|categories|department|types|విభాగం|వర్గాలు|विभाग|श्रेणी/.test(lower);

  if (hasReportIntent) {
    const replies = {
      en: 'Open Report an issue. Choose a category and describe the problem. Allow live location, take one camera photo and confirm consent. Submit and keep your tracking ID. An administrator reviews uncertain evidence.',
      hi: 'समस्या दर्ज करें खोलें। श्रेणी चुनें और समस्या लिखें। स्थान की अनुमति दें, कैमरे से एक फ़ोटो लें और सहमति दें। शिकायत भेजकर आईडी सहेजें। संदेह होने पर एडमिन जाँच करेंगे।',
      te: 'సమస్యను నివేదించండి తెరిచి రకాన్ని ఎంచుకోండి. వివరాలు రాసి, స్థానానికి అనుమతి ఇచ్చి కెమెరాతో ఒక్క ఫోటో తీయండి. సమ్మతి ఇచ్చి ఫిర్యాదు పంపి ఐడీ దాచుకోండి. సందేహం ఉంటే అడ్మిన్ పరిశీలిస్తారు.',
    };
    return {
      reply: replies[lang] || replies.en,
      language: lang,
      suggestedActions: [{ label: 'Report an Issue', path: '/report' }],
    };
  }

  if (hasStatusIntent) {
    const replies = {
      en: 'You can check any complaint status by sharing its tracking ID here (for example `CFX-AP-2026-0001`) or visiting the **Track Complaint** page to view the full 6-stage timeline (`Submitted → Under Review → Assigned → In Progress → Resolved → Citizen Verified`).',
      te: 'మీరు ఫిర్యాదు ట్రాకింగ్ ID (ఉదా: `CFX-AP-2026-0001`) ఇక్కడ పంపడం ద్వారా లేదా **Track Complaint** పేజీలో పూర్తి వివరాలను చూడవచ్చు.',
      hi: 'आप अपनी शिकायत की ट्रैकिंग आईडी (जैसे `CFX-AP-2026-0001`) यहाँ लिखकर या **Track Complaint** पेज पर जाकर 6-चरणीय स्थिति देख सकते हैं।',
    };
    return {
      reply: replies[lang] || replies.en,
      language: lang,
      suggestedActions: [{ label: 'Track Complaint', path: '/track' }],
    };
  }

  if (hasCategoryIntent) {
    const replies = {
      en: `CivicFix supports 11 civic issue categories: ${COMPLAINT_CATEGORIES.join(', ')}. Based on your description, our advisory AI recommends the appropriate department (Roads, Sanitation, Drainage, Water Supply, Streetlights & Electrical, or Public Infrastructure).`,
      te: 'CivicFix 11 రకాల ప్రజా సమస్యలను కవర్ చేస్తుంది: గుంతలు, పాడైన రోడ్లు, చెత్త, డ్రైనేజీ, నీటి లీకేజీ, నీటి సరఫరా, వీధి దీపాలు, పారిశుధ్యం, ఫుట్‌పాత్‌లు మరియు ప్రజా మౌలిక వసతులు.',
      hi: 'CivicFix 11 नागरिक श्रेणियों का समर्थन करता है: गड्ढे, खराब सड़कें, कचरा, नाली जाम, पानी का रिसाव, पेयजल समस्या, स्ट्रीट लाइट, स्वच्छता, फुटपाथ और सार्वजनिक बुनियादी ढांचा।',
    };
    return {
      reply: replies[lang] || replies.en,
      language: lang,
      suggestedActions: [{ label: 'Explore Live Map', path: '/map' }],
    };
  }

  // Try matching user query to a department suggestion using our NLP rules
  const matchedRule = CATEGORY_RULES.find((r) => r.keywords.some((kw) => lower.includes(kw.toLowerCase())));
  if (matchedRule) {
    const dept = await Department.findOne({ code: matchedRule.departmentCode }).lean();
    const replies = {
      en: `It sounds like a **${matchedRule.category}** issue. On CivicFix, this is typically routed to the **${dept?.name || matchedRule.departmentCode}** (advisory recommendation — municipal officers confirm final assignment). Would you like to report it now?`,
      te: `ఇది **${matchedRule.category}** సమస్యలా కనిపిస్తోంది. ఇది సాధారణంగా **${dept?.name || matchedRule.departmentCode}** విభాగానికి పంపబడుతుంది. మీరు ఇప్పుడే నివేదించాలనుకుంటున్నారా?`,
      hi: `यह **${matchedRule.category}** की समस्या लगती है। आमतौर पर इसे **${dept?.name || matchedRule.departmentCode}** को भेजा जाता है। क्या आप इसे अभी दर्ज करना चाहेंगे?`,
    };
    return {
      reply: replies[lang] || replies.en,
      language: lang,
      suggestedActions: [{ label: 'Report This Issue', path: '/report' }],
    };
  }

  const fallback = {
    en: 'Hello! I am **CivicBot**, your CivicFix assistant (English, తెలుగు, हिन्दी). I can help you register a complaint, explain categories, suggest departments, or check a tracking ID like `CFX-AP-2026-0001`. Note: I only provide verified platform data and never invent government policies or commitments.',
    te: 'నమస్కారం! నేను **CivicBot**. ఫిర్యాదు నమోదు చేయడం, విభాగాలను సూచించడం లేదా `CFX-AP-2026-0001` వంటి ట్రాకింగ్ ID స్థితిని తనిఖీ చేయడంలో నేను సహాయం చేస్తాను.',
    hi: 'नमस्ते! मैं **CivicBot** हूँ। मैं शिकायत दर्ज करने, विभाग की जानकारी देने या `CFX-AP-2026-0001` जैसी ट्रैकिंग आईडी की स्थिति जांचने में आपकी मदद कर सकता हूँ।',
  };
  return {
    reply: fallback[lang] || fallback.en,
    language: lang,
    suggestedActions: [
      { label: 'Report Issue', path: '/report' },
      { label: 'Track Complaint', path: '/track' },
      { label: 'Map', path: '/map' },
    ],
  };
}

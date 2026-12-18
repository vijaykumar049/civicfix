/**
 * Extensible multilingual configuration for Voice-Based Complaints,
 * translation, status labels, and user notifications.
 * Add new languages here without changing database schemas or pipeline code.
 */
export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', speechLocale: 'en-IN', rtl: false },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', speechLocale: 'te-IN', rtl: false },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLocale: 'hi-IN', rtl: false },
];

export const SUPPORTED_LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);

export function getLanguageMeta(code = 'en') {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export const STATUS_TRANSLATIONS = {
  en: {
    Submitted: 'Submitted',
    'Under Review': 'Under Review',
    Approved: 'Approved',
    Verified: 'Approved',
    Assigned: 'Assigned',
    'In Progress': 'In Progress',
    'Pending Verification': 'Pending Verification',
    Resolved: 'Resolved',
    'Citizen Verified': 'Citizen Verified',
    Reopened: 'Reopened',
    Rejected: 'Rejected',
  },
  te: {
    Submitted: 'నమోదు చేయబడింది',
    'Under Review': 'పరిశీలనలో ఉంది',
    Approved: 'ఆమోదించబడింది',
    Verified: 'ఆమోదించబడింది',
    Assigned: 'సిబ్బందికి కేటాయించబడింది',
    'In Progress': 'పని జరుగుతోంది',
    'Pending Verification': 'ధృవీకరణ పెండింగ్‌లో ఉంది',
    Resolved: 'పరిష్కరించబడింది',
    'Citizen Verified': 'పౌరుడు ధృవీకరించారు',
    Reopened: 'తిరిగి తెరవబడింది',
    Rejected: 'తిరస్కరించబడింది',
  },
  hi: {
    Submitted: 'दर्ज किया गया',
    'Under Review': 'समीक्षाधीन',
    Approved: 'स्वीकृत',
    Verified: 'स्वीकृत',
    Assigned: 'कर्मचारी को सौंपा गया',
    'In Progress': 'कार्य प्रगति पर है',
    'Pending Verification': 'सत्यापन लंबित',
    Resolved: 'समाधान हो गया',
    'Citizen Verified': 'नागरिक द्वारा सत्यापित',
    Reopened: 'पुनः खोला गया',
    Rejected: 'अस्वीकृत',
  },
};

export const PRIORITY_TRANSLATIONS = {
  en: { Low: 'Low', Medium: 'Medium', High: 'High', Critical: 'Critical', Emergency: 'Emergency' },
  te: { Low: 'తక్కువ', Medium: 'మధ్యస్థం', High: 'అధికం', Critical: 'క్లిష్టమైనది', Emergency: 'అత్యవసరం' },
  hi: { Low: 'कम', Medium: 'मध्यम', High: 'उच्च', Critical: 'गंभीर', Emergency: 'आपातकालीन' },
};

export const CATEGORY_TRANSLATIONS = {
  en: {},
  te: {
    Potholes: 'రోడ్డు గుంతలు',
    'Damaged roads': 'దెబ్బతిన్న రోడ్లు',
    'Garbage accumulation': 'చెత్త పేరుకుపోవడం',
    'Drainage blockages': 'డ్రైనేజీ అడ్డంకులు',
    'Water leakage': 'నీటి లీకేజీ',
    'Water supply problems': 'నీటి సరఫరా సమస్యలు',
    'Damaged streetlights': 'వీధి దీపాల సమస్య',
    'Public sanitation': 'ప్రజా పారిశుధ్యం',
    'Damaged footpaths': 'ఫుట్‌పాత్ నష్టం',
    'Public infrastructure damage': 'ప్రజా మౌలిక సదుపాయాల నష్టం',
    'Other civic issues': 'ఇతర పౌర సమస్యలు',
  },
  hi: {
    Potholes: 'सड़क के गड्ढे',
    'Damaged roads': 'क्षतिग्रस्त सड़कें',
    'Garbage accumulation': 'कचरा जमाव',
    'Drainage blockages': 'नाली/सीवर रुकावट',
    'Water leakage': 'पानी का रिसाव',
    'Water supply problems': 'जल आपूर्ति समस्या',
    'Damaged streetlights': 'खराब स्ट्रीट लाइट',
    'Public sanitation': 'सार्वजनिक स्वच्छता',
    'Damaged footpaths': 'टूटा फुटपाथ',
    'Public infrastructure damage': 'सार्वजनिक बुनियादी ढांचा क्षति',
    'Other civic issues': 'अन्य नागरिक समस्याएं',
  },
};

export function localizeStatus(status, lang = 'en') {
  return STATUS_TRANSLATIONS[lang]?.[status] || STATUS_TRANSLATIONS.en[status] || status;
}

export function localizePriority(priority, lang = 'en') {
  return PRIORITY_TRANSLATIONS[lang]?.[priority] || PRIORITY_TRANSLATIONS.en[priority] || priority;
}

export function localizeCategory(category, lang = 'en') {
  return CATEGORY_TRANSLATIONS[lang]?.[category] || category;
}

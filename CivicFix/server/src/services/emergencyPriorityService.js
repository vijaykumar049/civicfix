import { User } from '../models/index.js';
import { notifyUser, broadcastComplaintEvent } from './notificationService.js';
import { recordAudit } from './auditService.js';

const EMERGENCY_HAZARD_RULES = [
  { pattern: /live\s*wire|downed\s*wire|hanging\s*wire|electrocution|electric\s*shock|sparking\s*(pole|cable|transformer)/i, label: 'Live electrical wire / electrocution hazard' },
  { pattern: /gas\s*leak|lpg\s*leak|cooking\s*gas|gas\s*smell/i, label: 'Gas leak hazard' },
  { pattern: /open\s*manhole|uncovered\s*manhole|missing\s*manhole|మ్యాన్‌హోల్|मैनहोल/i, label: 'Open manhole fall hazard' },
  { pattern: /flood(ing)?|submerged|water\s*entered\s*houses|flash\s*flood|వరద|बाढ़/i, label: 'Severe flooding hazard' },
  { pattern: /fire\s*hazard|flames|on\s*fire|short\s*circuit|transformer\s*blast|అగ్ని|आग/i, label: 'Fire / short-circuit hazard' },
  { pattern: /building\s*collapse|wall\s*collapse|roof\s*collapse|bridge\s*collapse|sinkhole|కూలిపోయింది|इमारत\s*गिर/i, label: 'Structural collapse / sinkhole risk' },
  { pattern: /toxic|chemical\s*spill|sewage\s*mixing|contaminated\s*drinking\s*water/i, label: 'Toxic or acute public health contamination' },
];

const HIGH_PRIORITY_PATTERNS = [
  /school|college|hospital|clinic|ambulance|highway|junction|main\s*road|accident|skid|burst|severe|urgent|danger|children|elderly/i,
  /ప్రమాదం|ఆసుపత్రి|పాఠశాల|ప్రధాన\s*రహదారి/i,
  /दुर्घटना|अस्पताल|स्कूल|खतरनाक|मुख्य\s*सड़क/i,
];

const LOW_PRIORITY_PATTERNS = [
  /\b(minor|small|cosmetic|faded|peeling\s*paint|aesthetic)\b/i,
  /చిన్న/i,
  /छोटा/i,
];

/**
 * Analyzes complaint text, category, and image analysis signals to assign
 * Low / Medium / High / Emergency priority with clear AI reasoning.
 */
export async function detectEmergencyPriority({
  title = '',
  description = '',
  category = '',
  attachments = [],
  imageBuffers = [],
}) {
  const visionReasons = attachments
    .map((a) => a.imageQuality?.problemMatch?.reason || '')
    .filter(Boolean)
    .join(' ');
  const combined = `${title} ${description} ${category} ${visionReasons}`.trim();

  // Deterministic multilingual hazard analysis
  const emergencyHits = EMERGENCY_HAZARD_RULES.filter((r) => r.pattern.test(combined));
  if (emergencyHits.length > 0) {
    const signals = emergencyHits.map((h) => h.label);
    return {
      priority: 'Emergency',
      isEmergency: true,
      reasoning: `EMERGENCY detected: ${signals.join('; ')}. Immediate dispatch and queue bypass triggered.`,
      signals,
      provider: 'civicfix_hazard_nlp',
    };
  }

  const highHits = HIGH_PRIORITY_PATTERNS.filter((rx) => rx.test(combined));
  if (highHits.length > 0 || ['Water leakage', 'Drainage blockages', 'Potholes'].includes(category)) {
    const signals = highHits.length > 0 ? ['Sensitive zone / high-impact safety context detected'] : [`Category "${category}" typically poses direct commuter/public risk`];
    return {
      priority: 'High',
      isEmergency: false,
      reasoning: `Assigned High priority: ${signals[0]}.`,
      signals,
      provider: 'civicfix_hazard_nlp',
    };
  }

  if (LOW_PRIORITY_PATTERNS.some((rx) => rx.test(combined))) {
    return {
      priority: 'Low',
      isEmergency: false,
      reasoning: 'Assigned Low priority due to minor/cosmetic maintenance indicators.',
      signals: ['Minor or cosmetic issue indicators'],
      provider: 'civicfix_hazard_nlp',
    };
  }

  return {
    priority: 'Medium',
    isEmergency: false,
    reasoning: 'Assigned Medium priority based on standard municipal service impact.',
    signals: ['Standard municipal maintenance priority'],
    provider: 'civicfix_hazard_nlp',
  };
}

/**
 * Triggers instant emergency alerts (Socket.io push, in-app alert, email/SMS simulation)
 * to responsible department officers and administrators.
 */
export async function dispatchEmergencyAlerts({ complaint, department }) {
  if (!complaint) return { alertedUsers: 0 };

  const officerQuery = department
    ? { role: 'officer', departmentId: department._id, isActive: true }
    : { role: 'officer', isActive: true };
  let [officers, admins] = await Promise.all([
    User.find(officerQuery).select('_id email name phone').lean(),
    User.find({ role: 'admin', isActive: true }).select('_id email name phone').lean(),
  ]);
  if (officers.length === 0) {
    officers = await User.find({ role: 'officer', isActive: true }).select('_id email name phone').lean();
  }

  const recipients = [...officers, ...admins];
  const seen = new Set();
  let alertedUsers = 0;

  for (const r of recipients) {
    const key = String(r._id);
    if (seen.has(key)) continue;
    seen.add(key);
    await notifyUser({
      userId: r._id,
      userEmail: r.email,
      title: `🚨 EMERGENCY PRIORITY ALERT (${complaint.complaintId})`,
      message: `${complaint.title} in ${complaint.wardName}, ${complaint.city}. ${complaint.priorityAnalysis?.reasoning || 'Immediate intervention required.'}`,
      type: 'escalation',
      complaintRef: complaint._id,
      complaintCode: complaint.complaintId,
      sendEmail: true,
    });
    alertedUsers += 1;
  }

  broadcastComplaintEvent('complaint:emergency', {
    _id: complaint._id,
    complaintId: complaint.complaintId,
    title: complaint.title,
    category: complaint.category,
    priority: 'Emergency',
    wardName: complaint.wardName,
    city: complaint.city,
    reasoning: complaint.priorityAnalysis?.reasoning || '',
  });

  await recordAudit({
    actor: null,
    action: 'EMERGENCY_ALERT_DISPATCHED',
    resourceType: 'Complaint',
    resourceId: complaint.complaintId,
    details: {
      channels: ['socket_push', 'in_app', 'email_sms_sim'],
      alertedUsers,
      reasoning: complaint.priorityAnalysis?.reasoning || '',
    },
  });

  return { alertedUsers };
}

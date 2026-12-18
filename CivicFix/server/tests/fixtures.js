import fs from 'fs';
import path from 'path';
import {
  User,
  Department,
  Ward,
  Complaint,
  Assignment,
  Notification,
  Feedback,
  StatusHistory,
  CommunityVote,
  AIAnalysis,
  AuditLog,
  SystemSetting,
} from '../src/models/index.js';
import { DEFAULT_VALIDATION_CONFIG, DEFAULT_SLA_MATRIX, VALIDATION_SETTING_KEY, SLA_MATRIX_KEY } from '../src/config/validationConfig.js';
import { DEMO_UPLOADS_DIR } from '../src/config/paths.js';


import { randomBytes } from 'node:crypto';
import { initializeReferenceData } from '../src/seeds/seedData.js';
export const fixturePassword = randomBytes(18).toString('hex');
export async function seedDatabase() {
  if (!process.env.NODE_TEST_CONTEXT || process.env.USE_MEMORY_DB !== 'true') throw new Error('Fixtures require isolated tests.');
  const { departments, wards } = await initializeReferenceData();
  const deptByCode = Object.fromEntries(departments.map((d) => [d.code, d]));
  const wardByCode = Object.fromEntries(wards.map((w) => [w.code, w]));
  // 3. Seed Users across all 4 roles (test environment only)
  const demoPassHash = await User.hashPassword(fixturePassword);

  const users = await User.insertMany([
    {
      name: 'Ramesh Babu (Demo Citizen)',
      email: 'citizen@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'citizen',
      phone: '+91-98480-00001',
      city: 'Vijayawada',
      wardId: wardByCode['VJA-W01']._id,
      preferredLanguage: 'en',
      isDemoAccount: false,
    },
    {
      name: 'Sravani Reddy (Demo Citizen)',
      email: 'sravani@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'citizen',
      phone: '+91-98480-00002',
      city: 'Guntur',
      wardId: wardByCode['GNT-W04']._id,
      preferredLanguage: 'te',
      isDemoAccount: false,
    },
    {
      name: 'Karthik Varma (Demo Citizen)',
      email: 'karthik@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'citizen',
      phone: '+91-98480-00003',
      city: 'Visakhapatnam',
      wardId: wardByCode['VSP-W12']._id,
      preferredLanguage: 'en',
      isDemoAccount: false,
    },
    {
      name: 'Lakshmi Narayana (Demo Officer)',
      email: 'officer@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'officer',
      phone: '+91-98480-00010',
      city: 'Vijayawada',
      wardId: wardByCode['VJA-W01']._id,
      departmentId: deptByCode.ROADS._id,
      preferredLanguage: 'en',
      isDemoAccount: false,
    },
    {
      name: 'Padmavathi K. (Demo Sanitation Officer)',
      email: 'sanitation.officer@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'officer',
      phone: '+91-98480-00011',
      city: 'Guntur',
      wardId: wardByCode['GNT-W04']._id,
      departmentId: deptByCode.SANITATION._id,
      preferredLanguage: 'te',
      isDemoAccount: false,
    },
    {
      name: 'Srinivas Rao (Demo Field Worker)',
      email: 'worker@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'worker',
      phone: '+91-98480-00020',
      city: 'Vijayawada',
      wardId: wardByCode['VJA-W01']._id,
      departmentId: deptByCode.ROADS._id,
      preferredLanguage: 'te',
      isDemoAccount: false,
    },
    {
      name: 'Mahesh Yadav (Demo Field Worker)',
      email: 'worker2@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'worker',
      phone: '+91-98480-00021',
      city: 'Vijayawada',
      wardId: wardByCode['VJA-W08']._id,
      departmentId: deptByCode.ROADS._id,
      preferredLanguage: 'hi',
      isDemoAccount: false,
    },
    {
      name: 'Anitha Devi (Demo Administrator)',
      email: 'admin@civicfix.demo',
      passwordHash: demoPassHash,
      role: 'admin',
      phone: '+91-98480-00099',
      city: 'Vijayawada',
      preferredLanguage: 'en',
      isDemoAccount: false,
    },
  ]);

  const userByEmail = Object.fromEntries(users.map((u) => [u.email, u]));
  const citizen1 = userByEmail['citizen@civicfix.demo'];
  const citizen2 = userByEmail['sravani@civicfix.demo'];
  const citizen3 = userByEmail['karthik@civicfix.demo'];
  const officer1 = userByEmail['officer@civicfix.demo'];
  const officer2 = userByEmail['sanitation.officer@civicfix.demo'];
  const worker1 = userByEmail['worker@civicfix.demo'];
  const worker2 = userByEmail['worker2@civicfix.demo'];
  const admin1 = userByEmail['admin@civicfix.demo'];

  const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000);
  const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000);

  // 4. Seed 12 rich Andhra Pradesh complaints
  const sampleComplaints = [
    {
      complaintId: 'CFX-AP-2026-0001',
      citizenId: citizen1._id,
      title: 'Deep pothole near Benz Circle Bus Stop causing two-wheeler skids',
      description:
        'A 2-foot wide water-filled pothole has formed on the service lane near Benz Circle towards MG Road, Vijayawada. Multiple commuters have nearly fallen during evening traffic.',
      language: 'en',
      category: 'Potholes',
      images: [{ url: '/uploads/demo/pothole-before.svg', caption: 'Road surface crater near Benz Circle' }],
      location: { type: 'Point', coordinates: [80.6562, 16.4987] },
      address: 'Benz Circle Service Lane, MG Road, Vijayawada',
      city: 'Vijayawada',
      district: 'NTR',
      wardId: wardByCode['VJA-W01']._id,
      wardName: wardByCode['VJA-W01'].name,
      priority: 'Critical',
      status: 'Citizen Verified',
      departmentId: deptByCode.ROADS._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker1._id,
      aiConfidenceScore: 0.94,
      resolutionDeadline: hoursAgo(6),
      resolvedAt: hoursAgo(12),
      resolutionImages: [{ url: '/uploads/demo/pothole-after.svg', caption: 'Hot-mix asphalt patch and road marking restored' }],
      resolutionNotes: 'Patchwork completed with cold-milled asphalt compaction and reflective markings.',
      citizenVerification: { status: 'Verified', verifiedAt: hoursAgo(8), comment: 'Road is smooth and safe now. Thank you!' },
      supportCount: 28,
      stillExistsConfirmations: 0,
      createdAt: hoursAgo(60),
    },
    {
      complaintId: 'CFX-AP-2026-0002',
      citizenId: citizen2._id,
      title: 'Overflowing garbage bin outside Brodipet Market Lane 4',
      description:
        'Municipal waste bin has not been cleared for two days near Brodipet 4th Line, Guntur. Stray cattle are scattering waste onto the road.',
      language: 'en',
      category: 'Garbage accumulation',
      images: [{ url: '/uploads/demo/garbage-before.svg', caption: 'Overflowing waste point at Brodipet' }],
      location: { type: 'Point', coordinates: [80.4365, 16.3067] },
      address: '4th Line Brodipet, Guntur',
      city: 'Guntur',
      district: 'Guntur',
      wardId: wardByCode['GNT-W04']._id,
      wardName: wardByCode['GNT-W04'].name,
      priority: 'High',
      status: 'Citizen Verified',
      departmentId: deptByCode.SANITATION._id,
      assignedOfficerId: officer2._id,
      assignedWorkerId: worker2._id,
      aiConfidenceScore: 0.91,
      resolutionDeadline: hoursAgo(20),
      resolvedAt: hoursAgo(24),
      resolutionImages: [{ url: '/uploads/demo/garbage-after.svg', caption: 'Area sanitized and twin segregated bins placed' }],
      resolutionNotes: 'Cleared accumulated waste, disinfected perimeter, and installed dry/wet bins.',
      citizenVerification: { status: 'Verified', verifiedAt: hoursAgo(18), comment: 'Cleaned promptly and two new bins placed.' },
      supportCount: 19,
      createdAt: hoursAgo(48),
    },
    {
      complaintId: 'CFX-AP-2026-0003',
      citizenId: citizen1._id,
      title: 'Non-functional LED streetlights along Patamata Rythu Bazaar stretch',
      description:
        'Four consecutive streetlight poles have been dark since Tuesday near Patamata Rythu Bazaar, creating safety concerns for pedestrians after 7 PM.',
      language: 'en',
      category: 'Damaged streetlights',
      images: [{ url: '/uploads/demo/streetlight-before.svg', caption: 'Unlit street pole at Patamata' }],
      location: { type: 'Point', coordinates: [80.6685, 16.4932] },
      address: 'Rythu Bazaar Main Road, Patamata, Vijayawada',
      city: 'Vijayawada',
      district: 'NTR',
      wardId: wardByCode['VJA-W14']._id,
      wardName: wardByCode['VJA-W14'].name,
      priority: 'High',
      status: 'Resolved',
      departmentId: deptByCode.ELECTRICAL._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker1._id,
      aiConfidenceScore: 0.89,
      resolutionDeadline: hoursFromNow(8),
      resolvedAt: hoursAgo(2),
      resolutionImages: [{ url: '/uploads/demo/streetlight-after.svg', caption: 'Faulty driver replaced and LED fixtures tested' }],
      resolutionNotes: 'Replaced burnt timer contactor and 2 LED luminaires.',
      citizenVerification: { status: 'Pending' },
      supportCount: 15,
      createdAt: hoursAgo(30),
    },
    {
      complaintId: 'CFX-AP-2026-0004',
      citizenId: citizen3._id,
      title: 'Blocked stormwater drain causing water stagnation at MVP Colony Sector 5',
      description:
        'Plastic silt and debris have choked the roadside storm drain grille in MVP Colony Sector 5, Visakhapatnam, causing waterlogging.',
      language: 'en',
      category: 'Drainage blockages',
      images: [{ url: '/uploads/demo/drainage-before.svg', caption: 'Clogged roadside storm drain' }],
      location: { type: 'Point', coordinates: [83.3324, 17.7413] },
      address: 'Sector 5 Main Road, MVP Colony, Visakhapatnam',
      city: 'Visakhapatnam',
      district: 'Visakhapatnam',
      wardId: wardByCode['VSP-W12']._id,
      wardName: wardByCode['VSP-W12'].name,
      priority: 'High',
      status: 'Citizen Verified',
      departmentId: deptByCode.DRAINAGE._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker2._id,
      aiConfidenceScore: 0.92,
      resolutionDeadline: hoursAgo(30),
      resolvedAt: hoursAgo(36),
      resolutionImages: [{ url: '/uploads/demo/drainage-after.svg', caption: 'Desilted drain grille and cleared flow' }],
      resolutionNotes: 'Removed 120 kg of silt and restored storm water flow.',
      citizenVerification: { status: 'Verified', verifiedAt: hoursAgo(32), comment: 'Water drains smoothly now.' },
      supportCount: 22,
      createdAt: hoursAgo(80),
    },
    {
      complaintId: 'CFX-AP-2026-0005',
      citizenId: citizen1._id,
      title: 'Cracked asphalt and potholes near Besant Road Junction, Governorpet',
      description:
        'Heavy commercial vehicles have damaged the road surface near Besant Road entrance, creating potholes and dust.',
      language: 'en',
      category: 'Damaged roads',
      images: [{ url: '/uploads/demo/pothole-before.svg', caption: 'Road deterioration at Besant Road' }],
      location: { type: 'Point', coordinates: [80.6295, 16.5122] },
      address: 'Besant Road Junction, Governorpet, Vijayawada',
      city: 'Vijayawada',
      district: 'NTR',
      wardId: wardByCode['VJA-W08']._id,
      wardName: wardByCode['VJA-W08'].name,
      priority: 'High',
      status: 'In Progress',
      departmentId: deptByCode.ROADS._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker1._id,
      aiConfidenceScore: 0.87,
      resolutionDeadline: hoursFromNow(18),
      supportCount: 14,
      stillExistsConfirmations: 5,
      createdAt: hoursAgo(22),
    },
    {
      complaintId: 'CFX-AP-2026-0006',
      citizenId: citizen2._id,
      title: 'ప్రధాన రహదారి పైపు లైన్ నీటి లీకేజీ - ఒంగోలు ట్రంక్ రోడ్',
      description:
        'ఒంగోలు ట్రంక్ రోడ్ గాంధీ బొమ్మ సెంటర్ దగ్గర తాగునీటి పైపు పగిలి రోడ్డుపై నీరు వృథా అవుతోంది.',
      language: 'te',
      category: 'Water leakage',
      images: [{ url: '/uploads/demo/water-leak.svg', caption: 'Drinking water pipeline leak at Trunk Road' }],
      location: { type: 'Point', coordinates: [80.0499, 15.5057] },
      address: 'Gandhi Bomma Center, Trunk Road, Ongole',
      city: 'Ongole',
      district: 'Prakasam',
      wardId: wardByCode['OGL-W03']._id,
      wardName: wardByCode['OGL-W03'].name,
      priority: 'Critical',
      status: 'Assigned',
      departmentId: deptByCode.WATER._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker1._id,
      aiConfidenceScore: 0.93,
      resolutionDeadline: hoursFromNow(10),
      supportCount: 17,
      stillExistsConfirmations: 6,
      createdAt: hoursAgo(14),
    },
    {
      complaintId: 'CFX-AP-2026-0007',
      citizenId: citizen3._id,
      title: 'तिरूपति बाईपास रोड के पास फुटपाथ की टूटी टाइलें',
      description:
        'तिरूपति तिरुमाला बाईपास रोड के पास पैदल चलने वाला फुटपाथ टूट गया है जिससे बुजुर्गों को चलने में परेशानी हो रही है।',
      language: 'hi',
      category: 'Damaged footpaths',
      images: [{ url: '/uploads/demo/pothole-before.svg', caption: 'Broken pedestrian footpath tiles' }],
      location: { type: 'Point', coordinates: [79.4192, 13.6288] },
      address: 'Tirumala Bypass Road, Tirupati',
      city: 'Tirupati',
      district: 'Tirupati',
      wardId: wardByCode['TPT-W02']._id,
      wardName: wardByCode['TPT-W02'].name,
      priority: 'Medium',
      status: 'Under Review',
      departmentId: deptByCode.ROADS._id,
      assignedOfficerId: officer1._id,
      aiConfidenceScore: 0.85,
      resolutionDeadline: hoursFromNow(36),
      supportCount: 9,
      stillExistsConfirmations: 2,
      createdAt: hoursAgo(10),
    },
    {
      complaintId: 'CFX-AP-2026-0008',
      citizenId: citizen1._id,
      title: 'Uncovered pothole cluster near Siddhartha College Gate, Vijayawada',
      description:
        'Three potholes near the college bus stop are overdue for patching. School and college buses slow down abruptly.',
      language: 'en',
      category: 'Potholes',
      images: [{ url: '/uploads/demo/pothole-before.svg', caption: 'Potholes outside college gate' }],
      location: { type: 'Point', coordinates: [80.648, 16.5062] },
      address: 'Siddhartha Nagar Main Road, Vijayawada',
      city: 'Vijayawada',
      district: 'NTR',
      wardId: wardByCode['VJA-W01']._id,
      wardName: wardByCode['VJA-W01'].name,
      priority: 'Critical',
      status: 'Assigned',
      departmentId: deptByCode.ROADS._id,
      assignedOfficerId: officer1._id,
      assignedWorkerId: worker2._id,
      aiConfidenceScore: 0.91,
      resolutionDeadline: hoursAgo(4), // Intentionally overdue to showcase overdue escalation!
      escalated: true,
      escalatedAt: hoursAgo(1),
      supportCount: 31,
      stillExistsConfirmations: 9,
      createdAt: hoursAgo(54),
    },
    {
      complaintId: 'CFX-AP-2026-0009',
      citizenId: citizen2._id,
      title: 'Irregular drinking water pressure in Arundalpet 7th Line, Guntur',
      description:
        'Morning tap water supply has dropped to very low pressure for the last 4 days in Arundalpet 7th Line.',
      language: 'en',
      category: 'Water supply problems',
      images: [{ url: '/uploads/demo/water-leak.svg', caption: 'Valve chamber inspection needed' }],
      location: { type: 'Point', coordinates: [80.4442, 16.3008] },
      address: '7th Line Arundalpet, Guntur',
      city: 'Guntur',
      district: 'Guntur',
      wardId: wardByCode['GNT-W11']._id,
      wardName: wardByCode['GNT-W11'].name,
      priority: 'High',
      status: 'Submitted',
      departmentId: deptByCode.WATER._id,
      aiConfidenceScore: 0.84,
      resolutionDeadline: hoursFromNow(24),
      supportCount: 11,
      createdAt: hoursAgo(5),
    },
    {
      complaintId: 'CFX-AP-2026-0010',
      citizenId: citizen3._id,
      title: 'Damaged bus shelter roof & seating at Dwaraka Nagar RTC Complex',
      description:
        'Corrugated roof sheet at the city bus shelter in Dwaraka Nagar, Visakhapatnam has loosened during winds.',
      language: 'en',
      category: 'Public infrastructure damage',
      images: [{ url: '/uploads/demo/pothole-before.svg', caption: 'Bus shelter structure requiring weld repair' }],
      location: { type: 'Point', coordinates: [83.3095, 17.7285] },
      address: 'Dwaraka Nagar Main Bus Bay, Visakhapatnam',
      city: 'Visakhapatnam',
      district: 'Visakhapatnam',
      wardId: wardByCode['VSP-W18']._id,
      wardName: wardByCode['VSP-W18'].name,
      priority: 'High',
      status: 'Under Review',
      departmentId: deptByCode.INFRA._id,
      aiConfidenceScore: 0.88,
      resolutionDeadline: hoursFromNow(40),
      supportCount: 13,
      createdAt: hoursAgo(16),
    },
    {
      complaintId: 'CFX-AP-2026-0011',
      citizenId: citizen2._id,
      title: 'Public sanitation & blocked urinal near Kurnool Road Bus Stand, Ongole',
      description:
        'Public sanitation block near Kurnool Road requires immediate cleaning and water connection restoration.',
      language: 'en',
      category: 'Public sanitation',
      images: [{ url: '/uploads/demo/garbage-before.svg', caption: 'Sanitation block surroundings' }],
      location: { type: 'Point', coordinates: [80.0365, 15.5125] },
      address: 'Kurnool Road Bus Stand, Ongole',
      city: 'Ongole',
      district: 'Prakasam',
      wardId: wardByCode['OGL-W09']._id,
      wardName: wardByCode['OGL-W09'].name,
      priority: 'Medium',
      status: 'Submitted',
      departmentId: deptByCode.SANITATION._id,
      aiConfidenceScore: 0.82,
      resolutionDeadline: hoursFromNow(20),
      supportCount: 7,
      createdAt: hoursAgo(4),
    },
  ];

  const createdComplaints = [];
  for (const item of sampleComplaints) {
    const doc = await Complaint.create({ ...item, isDemoData: true });
    createdComplaints.push(doc);

    // Build authentic StatusHistory timeline up to the complaint's current status
    const stages = ['Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Citizen Verified'];
    const targetIdx = Math.max(0, stages.indexOf(doc.status));
    const historyIds = [];

    for (let i = 0; i <= targetIdx; i++) {
      const stage = stages[i];
      const actor =
        stage === 'Submitted' || stage === 'Citizen Verified'
          ? citizen1
          : stage === 'Under Review' || stage === 'Assigned'
          ? officer1
          : worker1;
      const entry = await StatusHistory.create({
        complaintId: doc._id,
        fromStatus: i === 0 ? null : stages[i - 1],
        toStatus: stage,
        changedBy: actor._id,
        changedByRole: actor.role,
        changedByName: actor.name,
        note:
          stage === 'Submitted'
            ? 'Complaint registered via CivicFix web portal.'
            : stage === 'Under Review'
            ? 'Municipal officer reviewed AI priority & verified ward jurisdiction.'
            : stage === 'Assigned'
            ? `Assigned to field technician (${worker1.name}).`
            : stage === 'In Progress'
            ? 'Field crew reached site and started repair work.'
            : stage === 'Resolved'
            ? doc.resolutionNotes || 'Work completed and resolution evidence uploaded.'
            : doc.citizenVerification?.comment || 'Citizen confirmed satisfactory resolution.',
        createdAt: new Date(doc.createdAt.getTime() + i * 3600 * 1000 * 2),
      });
      historyIds.push(entry._id);
    }

    doc.statusHistory = historyIds;
    await doc.save();

    if (['Assigned', 'In Progress', 'Resolved', 'Citizen Verified'].includes(doc.status) && doc.assignedWorkerId) {
      await Assignment.create({
        complaintId: doc._id,
        departmentId: doc.departmentId,
        officerId: doc.assignedOfficerId || officer1._id,
        workerId: doc.assignedWorkerId,
        priority: doc.priority,
        instructions: 'Follow safety barricading protocol and upload clear after-repair evidence.',
        deadline: doc.resolutionDeadline || hoursFromNow(24),
        status:
          doc.status === 'Assigned'
            ? 'Assigned'
            : doc.status === 'In Progress'
            ? 'In Progress'
            : 'Completed',
        completedAt: doc.resolvedAt || null,
      });
    }

    await AIAnalysis.create({
      complaintId: doc._id,
      requestedBy: doc.citizenId,
      inputText: `${doc.title} ${doc.description}`,
      detectedLanguage: doc.language,
      suggestedCategory: doc.category,
      suggestedPriority: doc.priority,
      suggestedDepartmentCode:
        Object.values(deptByCode).find((d) => String(d._id) === String(doc.departmentId))?.code || 'ROADS',
      suggestedDepartmentName:
        Object.values(deptByCode).find((d) => String(d._id) === String(doc.departmentId))?.name || 'Roads',
      generatedTitle: doc.title,
      generatedDescription: doc.description,
      confidenceScore: doc.aiConfidenceScore,
      explanation: 'Advisory demo AI analysis generated during seed initialization.',
      provider: 'civicfix_local_nlp',
      isAdvisoryOnly: true,
    });
  }

  // 5. Seed Feedback, CommunityVotes, Notifications, SystemSettings, AuditLogs
  await Feedback.insertMany([
    {
      complaintId: createdComplaints[0]._id,
      userId: citizen1._id,
      rating: 5,
      comment: 'Very fast pothole repair at Benz Circle. Before/after photos gave full transparency.',
      isVerifiedResolution: true,
    },
    {
      complaintId: createdComplaints[1]._id,
      userId: citizen2._id,
      rating: 5,
      comment: 'Brodipet market lane looks clean and twin waste bins are helpful.',
      isVerifiedResolution: true,
    },
    {
      complaintId: createdComplaints[3]._id,
      userId: citizen3._id,
      rating: 4,
      comment: 'Drainage desilting worked well ahead of rains in MVP Colony.',
      isVerifiedResolution: true,
    },
  ]);

  await CommunityVote.insertMany([
    { complaintId: createdComplaints[4]._id, userId: citizen1._id, voteType: 'support', comment: 'Heavy traffic bottleneck here every evening.' },
    { complaintId: createdComplaints[4]._id, userId: citizen2._id, voteType: 'still_exists', comment: 'Confirmed still under repair near Besant Road.' },
    { complaintId: createdComplaints[7]._id, userId: citizen1._id, voteType: 'support', comment: 'Urgent safety hazard for college buses.' },
    { complaintId: createdComplaints[7]._id, userId: citizen3._id, voteType: 'still_exists', comment: 'Still needs patching.' },
  ]);

  await Notification.insertMany([
    {
      userId: citizen1._id,
      title: 'Streetlight Repair Completed',
      message: 'CFX-AP-2026-0003 has been marked Resolved. Please verify the after-repair photo.',
      type: 'resolution_uploaded',
      complaintRef: createdComplaints[2]._id,
      complaintCode: 'CFX-AP-2026-0003',
    },
    {
      userId: officer1._id,
      title: 'Overdue Escalation Alert',
      message: 'CFX-AP-2026-0008 (Siddhartha College Gate potholes) exceeded SLA deadline.',
      type: 'escalation',
      complaintRef: createdComplaints[7]._id,
      complaintCode: 'CFX-AP-2026-0008',
    },
    {
      userId: worker1._id,
      title: 'New Field Task Assigned',
      message: 'You are assigned to CFX-AP-2026-0005 (Besant Road Junction, Vijayawada).',
      type: 'worker_assigned',
      complaintRef: createdComplaints[4]._id,
      complaintCode: 'CFX-AP-2026-0005',
    },
    {
      userId: admin1._id,
      title: 'Daily CivicFix Demo Summary',
      message: '11 simulated Andhra Pradesh civic cases initialized across 5 cities.',
      type: 'system',
    },
  ]);

  await SystemSetting.insertMany([
    {
      key: 'escalation_sla_hours',
      value: { Low: 96, Medium: 48, High: 24, Critical: 12 },
      description: 'Configurable overdue complaint escalation thresholds in hours.',
      updatedBy: admin1._id,
    },
    {
      key: 'duplicate_detection_radius_meters',
      value: 450,
      description: 'Geospatial radius used by AI duplicate detection.',
      updatedBy: admin1._id,
    },
    {
      key: 'public_map_privacy_mask_meters',
      value: 75,
      description: 'Random coordinate jitter applied to residential privacy-protected complaints on public maps.',
      updatedBy: admin1._id,
    },
    {
      key: 'demo_banner_enabled',
      value: true,
      description: 'Clearly labels simulated departments, complaints, and analytics as demonstration data.',
      updatedBy: admin1._id,
    },
    {
      key: VALIDATION_SETTING_KEY,
      value: DEFAULT_VALIDATION_CONFIG,
      description: 'Configurable thresholds for live capture, GPS accuracy, validation trust scores, and duplicate detection.',
      updatedBy: admin1._id,
    },
    {
      key: SLA_MATRIX_KEY,
      value: DEFAULT_SLA_MATRIX,
      description: 'Configurable SLA hours per category and priority, plus escalation step intervals.',
      updatedBy: admin1._id,
    },
  ]);

  await AuditLog.insertMany([
    {
      actorId: admin1._id,
      actorEmail: admin1.email,
      actorRole: 'admin',
      action: 'SYSTEM_SEED_INITIALIZED',
      resourceType: 'System',
      details: { cities: ['Vijayawada', 'Guntur', 'Ongole', 'Tirupati', 'Visakhapatnam'], complaintsSeeded: createdComplaints.length },
    },
  ]);

  console.log(`[Seed] Seeded ${users.length} users, ${departments.length} departments, ${wards.length} wards, ${createdComplaints.length} complaints.`);
  return { skipped: false, complaints: createdComplaints.length };
}

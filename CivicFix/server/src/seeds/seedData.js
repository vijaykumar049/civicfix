import { DEFAULT_VALIDATION_CONFIG, DEFAULT_SLA_MATRIX, VALIDATION_SETTING_KEY, SLA_MATRIX_KEY } from '../config/validationConfig.js';
import { Department, Ward, SystemSetting } from '../models/index.js';
import { ensureAdmin } from '../config/bootstrap.js';

export async function initializeReferenceData({ returnRows = true } = {}) {
  // 1. Seed Departments (Simulated Andhra Pradesh Municipal Departments)
  const departmentDefaults = [
    {
      code: 'ROADS',
      name: 'Roads & Infrastructure Engineering',
      description: 'Maintains city roads, potholes, footpaths, culverts, and civic structures.',
      categories: ['Potholes', 'Damaged roads', 'Damaged footpaths', 'Public infrastructure damage'],
      slaHours: 48,
      isSimulated: true,
    },
    {
      code: 'SANITATION',
      name: 'Solid Waste & Public Sanitation',
      description: 'Door-to-door garbage collection, public toilets, and market cleanliness.',
      categories: ['Garbage accumulation', 'Public sanitation'],
      slaHours: 24,
      isSimulated: true,
    },
    {
      code: 'DRAINAGE',
      name: 'Stormwater & Underground Drainage',
      description: 'Manhole repairs, desilting of storm drains, and waterlogging prevention.',
      categories: ['Drainage blockages'],
      slaHours: 36,
      isSimulated: true,
    },
    {
      code: 'WATER',
      name: 'Municipal Water Supply & Pipelines',
      description: 'Drinking water supply schedules, pipeline bursts, and leakage repairs.',
      categories: ['Water leakage', 'Water supply problems'],
      slaHours: 24,
      isSimulated: true,
    },
    {
      code: 'ELECTRICAL',
      name: 'Street Lighting & Civic Electrical',
      description: 'LED streetlight maintenance, feeder pillars, and junction lighting.',
      categories: ['Damaged streetlights'],
      slaHours: 36,
      isSimulated: true,
    },
    {
      code: 'INFRA',
      name: 'Parks, Shelters & Public Assets',
      description: 'Bus shelters, parks, public benches, and municipal civic spaces.',
      categories: ['Public infrastructure damage'],
      slaHours: 72,
      isSimulated: true,
    },
    {
      code: 'GENERAL',
      name: 'General Municipal Grievance Cell',
      description: 'Cross-departmental civic requests and uncategorized community issues.',
      categories: ['Other civic issues'],
      slaHours: 72,
      isSimulated: true,
    },
  ];


  // 2. Seed Wards across Vijayawada, Guntur, Ongole, Tirupati, Visakhapatnam (with GeoJSON polygon boundaries)
  const makeWardBox = (lng, lat, dLng = 0.035, dLat = 0.035) => ({
    type: 'Polygon',
    coordinates: [
      [
        [Number((lng - dLng).toFixed(4)), Number((lat - dLat).toFixed(4))],
        [Number((lng + dLng).toFixed(4)), Number((lat - dLat).toFixed(4))],
        [Number((lng + dLng).toFixed(4)), Number((lat + dLat).toFixed(4))],
        [Number((lng - dLng).toFixed(4)), Number((lat + dLat).toFixed(4))],
        [Number((lng - dLng).toFixed(4)), Number((lat - dLat).toFixed(4))],
      ],
    ],
  });

  const wardDefaults = [
    { code: 'VJA-W01', name: 'Ward 1 - Benz Circle & MG Road', city: 'Vijayawada', district: 'NTR', center: { type: 'Point', coordinates: [80.6562, 16.4987] }, boundary: makeWardBox(80.6562, 16.4987), populationEstimate: 42000 },
    { code: 'VJA-W08', name: 'Ward 8 - Governorpet', city: 'Vijayawada', district: 'NTR', center: { type: 'Point', coordinates: [80.6295, 16.5122] }, boundary: makeWardBox(80.6295, 16.5122), populationEstimate: 38500 },
    { code: 'VJA-W14', name: 'Ward 14 - Patamata', city: 'Vijayawada', district: 'NTR', center: { type: 'Point', coordinates: [80.6685, 16.4932] }, boundary: makeWardBox(80.6685, 16.4932), populationEstimate: 35000 },
    { code: 'GNT-W04', name: 'Ward 4 - Brodipet', city: 'Guntur', district: 'Guntur', center: { type: 'Point', coordinates: [80.4365, 16.3067] }, boundary: makeWardBox(80.4365, 16.3067), populationEstimate: 41000 },
    { code: 'GNT-W11', name: 'Ward 11 - Arundalpet', city: 'Guntur', district: 'Guntur', center: { type: 'Point', coordinates: [80.4442, 16.3008] }, boundary: makeWardBox(80.4442, 16.3008), populationEstimate: 36000 },
    { code: 'OGL-W03', name: 'Ward 3 - Trunk Road & Gandhi Bomma', city: 'Ongole', district: 'Prakasam', center: { type: 'Point', coordinates: [80.0499, 15.5057] }, boundary: makeWardBox(80.0499, 15.5057), populationEstimate: 29500 },
    { code: 'OGL-W09', name: 'Ward 9 - Kurnool Road', city: 'Ongole', district: 'Prakasam', center: { type: 'Point', coordinates: [80.0365, 15.5125] }, boundary: makeWardBox(80.0365, 15.5125), populationEstimate: 27000 },
    { code: 'TPT-W02', name: 'Ward 2 - Tirumala Bypass Road', city: 'Tirupati', district: 'Tirupati', center: { type: 'Point', coordinates: [79.4192, 13.6288] }, boundary: makeWardBox(79.4192, 13.6288), populationEstimate: 44000 },
    { code: 'TPT-W07', name: 'Ward 7 - Korlagunta', city: 'Tirupati', district: 'Tirupati', center: { type: 'Point', coordinates: [79.4312, 13.6215] }, boundary: makeWardBox(79.4312, 13.6215), populationEstimate: 33000 },
    { code: 'VSP-W12', name: 'Ward 12 - MVP Colony', city: 'Visakhapatnam', district: 'Visakhapatnam', center: { type: 'Point', coordinates: [83.3324, 17.7413] }, boundary: makeWardBox(83.3324, 17.7413), populationEstimate: 48000 },
    { code: 'VSP-W18', name: 'Ward 18 - Dwaraka Nagar', city: 'Visakhapatnam', district: 'Visakhapatnam', center: { type: 'Point', coordinates: [83.3095, 17.7285] }, boundary: makeWardBox(83.3095, 17.7285), populationEstimate: 45500 },
  ];


  // Never overwrite existing records. The starter wards are illustrative boundaries.
  await Promise.all([[Department, departmentDefaults], [Ward, wardDefaults]].map(async ([Model, rows]) => {
    if (!await Model.exists({})) {
      await Model.bulkWrite(rows.map(row => ({ updateOne: {
        filter: { code: row.code }, update: { $setOnInsert: row }, upsert: true
      }})));
    }
  }));
  if (!returnRows) return;
  const [departments, wards] = await Promise.all([Department.find(), Ward.find()]);
  return { departments, wards };
}

export async function seedDatabase() {
  const admin = await ensureAdmin();
  await Promise.all([
    initializeReferenceData({ returnRows: false }),
    ...[[VALIDATION_SETTING_KEY, DEFAULT_VALIDATION_CONFIG], [SLA_MATRIX_KEY, DEFAULT_SLA_MATRIX]]
      .map(([key,value]) => SystemSetting.updateOne({ key }, { $setOnInsert: { value, updatedBy: admin._id } }, { upsert: true })),
  ]);
}

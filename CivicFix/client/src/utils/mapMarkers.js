export const DEFAULT_MAP_CENTER = { lat: 16.5062, lng: 80.648 };
export const DEFAULT_MAP_ZOOM = 7;
export const MARKER_SIZE = 22;
export const CLUSTER_SIZE = 36;
export const SELECTED_MARKER_SIZE = 24;
export const SELECTED_MARKER_COLOR = '#2563EB';

const GRID_DEGREES_BY_ZOOM = [
  { maxZoom: 8, gridDeg: 0.35 },
  { maxZoom: 10, gridDeg: 0.12 },
  { maxZoom: 12, gridDeg: 0.04 },
];
const CLUSTER_DISABLED_FROM_ZOOM = 13;

export function complaintStatusColor(complaint) {
  if (['Resolved', 'Citizen Verified'].includes(complaint?.status)) return '#10B981';
  if (complaint?.priority === 'Emergency') return '#DC2626';
  if (complaint?.priority === 'Critical' || complaint?.status === 'Reopened') return '#E11D48';
  if (['Assigned', 'In Progress'].includes(complaint?.status)) return '#2563EB';
  return '#F59E0B';
}

export function complaintCoordinates(complaint) {
  const coordinates = complaint?.location?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const lng = Number(coordinates[0]);
  const lat = Number(coordinates[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function buildCircleIcon(maps, color, size = MARKER_SIZE) {
  const half = size / 2;
  const strokeWidth = 3;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${half}" cy="${half}" r="${half - strokeWidth / 2}" fill="${color}" stroke="#ffffff" stroke-width="${strokeWidth}"/>` +
    `</svg>`;
  return {
    url: svgDataUrl(svg),
    scaledSize: new maps.Size(size, size),
    anchor: new maps.Point(half, half),
  };
}

export function buildClusterIcon(maps, count) {
  const half = CLUSTER_SIZE / 2;
  const fontSize = count > 99 ? 11 : count > 9 ? 13 : 14;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CLUSTER_SIZE}" height="${CLUSTER_SIZE}" viewBox="0 0 ${CLUSTER_SIZE} ${CLUSTER_SIZE}">` +
    `<circle cx="${half}" cy="${half}" r="${half - 1.5}" fill="#2563EB" stroke="#ffffff" stroke-width="3"/>` +
    `<text x="${half}" y="${half}" text-anchor="middle" dominant-baseline="central" font-family="Manrope, Arial, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${count}</text>` +
    `</svg>`;
  return {
    url: svgDataUrl(svg),
    scaledSize: new maps.Size(CLUSTER_SIZE, CLUSTER_SIZE),
    anchor: new maps.Point(half, half),
  };
}

function gridDegreesForZoom(zoom) {
  const match = GRID_DEGREES_BY_ZOOM.find((entry) => zoom <= entry.maxZoom);
  return match ? match.gridDeg : GRID_DEGREES_BY_ZOOM[GRID_DEGREES_BY_ZOOM.length - 1].gridDeg;
}

/**
 * Groups complaints into zoom-aware grid clusters.
 * Returns `{ type: 'single', complaint, lat, lng }` or `{ type: 'cluster', count, lat, lng }`.
 */
export function clusterComplaints(complaints = [], showClusters = true, zoom = DEFAULT_MAP_ZOOM) {
  const located = complaints
    .map((complaint) => ({ complaint, coords: complaintCoordinates(complaint) }))
    .filter((entry) => entry.coords);

  if (!showClusters || zoom >= CLUSTER_DISABLED_FROM_ZOOM) {
    return located.map(({ complaint, coords }) => ({ type: 'single', complaint, lat: coords.lat, lng: coords.lng }));
  }

  const gridDeg = gridDegreesForZoom(zoom);
  const buckets = new Map();
  for (const entry of located) {
    const key = `${Math.round(entry.coords.lat / gridDeg)}:${Math.round(entry.coords.lng / gridDeg)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(entry);
  }

  const items = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      const { complaint, coords } = group[0];
      items.push({ type: 'single', complaint, lat: coords.lat, lng: coords.lng });
      continue;
    }
    const lat = group.reduce((sum, entry) => sum + entry.coords.lat, 0) / group.length;
    const lng = group.reduce((sum, entry) => sum + entry.coords.lng, 0) / group.length;
    items.push({ type: 'cluster', count: group.length, lat, lng });
  }
  return items;
}

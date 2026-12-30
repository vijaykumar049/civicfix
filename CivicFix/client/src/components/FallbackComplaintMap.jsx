import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { clusterComplaints, complaintCoordinates, complaintStatusColor, DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from '../utils/mapMarkers';

const tileUrl = import.meta.env.VITE_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';
const valid = (lat, lng) => Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;

export default function FallbackComplaintMap({ complaints, center, zoom, heightClass, showHeatmap, showClusters,
  selectable, selectedPosition, accuracyRadiusMeters, searchRadiusMeters, onSelectLocation, onOpenTimeline, onUseGoogle, t }) {
  const root = useRef(null);
  const handlers = useRef({ selectable, onSelectLocation, onOpenTimeline });
  handlers.current = { selectable, onSelectLocation, onOpenTimeline };
  const [map, setMap] = useState(null);
  const [level, setLevel] = useState(DEFAULT_MAP_ZOOM);
  const [tileError, setTileError] = useState(false);
  const lat = Number(center?.[0]), lng = Number(center?.[1]);
  const safeZoom = Number.isFinite(Number(zoom)) ? Math.min(19, Math.max(4, Number(zoom))) : DEFAULT_MAP_ZOOM;

  useEffect(() => {
    if (!root.current) return;
    const instance = L.map(root.current, { minZoom: 4, maxZoom: 19 });
    instance.setView([DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng], DEFAULT_MAP_ZOOM);
    const tiles = L.tileLayer(tileUrl, { maxZoom: 19, attribution }).addTo(instance);
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    instance.on('zoomend', () => setLevel(instance.getZoom()));
    instance.on('click', (event) => {
      const { selectable, onSelectLocation } = handlers.current;
      if (selectable) onSelectLocation?.({ lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) });
    });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => instance.invalidateSize({ pan: false })) : null;
    observer?.observe(root.current);
    setMap(instance);
    return () => { observer?.disconnect(); instance.remove(); };
  }, []);

  useEffect(() => {
    if (!map) return;
    const pos = valid(lat, lng) ? [lat, lng] : [DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng];
    map.setView(pos, safeZoom);
  }, [map, lat, lng, safeZoom]);

  useEffect(() => {
    if (!map) return;
    const layer = L.layerGroup().addTo(map);
    if (!selectable) {
      if (showHeatmap) for (const c of complaints) {
        const p = complaintCoordinates(c);
        if (!p || !valid(p.lat, p.lng)) continue;
        const radius = ({ Emergency: 1150, Critical: 950, High: 700 })[c.priority] || 480;
        L.circle([p.lat, p.lng], { radius, color: '#f97316', fillOpacity: 0.22, stroke: false, interactive: false }).addTo(layer);
      }
      const located = complaints.filter(c => { const p = complaintCoordinates(c); return p && valid(p.lat,p.lng); });
      for (const item of clusterComplaints(located, showClusters, level)) {
        if (item.type === 'cluster') {
          const icon = L.divIcon({ className: '', iconSize: [36,36], iconAnchor: [18,18],
            html: '<span style="display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#00715e;color:#fff;border:2px solid white;font-weight:bold">' + Number(item.count) + '</span>' });
          L.marker([item.lat,item.lng], { icon, title: item.count + ' complaints' }).on('click', () => map.setView([item.lat,item.lng], Math.min(15, level + 3))).addTo(layer);
          continue;
        }
        const complaint = item.complaint;
        const marker = L.circleMarker([item.lat,item.lng], { radius: 10, color: '#fff', weight: 3, fillColor: complaintStatusColor(complaint), fillOpacity: 1 }).addTo(layer);
        const box = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = complaint.title || complaint.complaintId || 'Complaint'; box.append(title);
        const detail = document.createElement('p'); detail.textContent = [t(complaint.status), t(complaint.category)].filter(Boolean).join(' · '); box.append(detail);
        const open = document.createElement('button'); open.type = 'button'; open.textContent = t('trackId') + ' · ' + (complaint.complaintId || '');
        open.style.cssText = 'color:#00715e;cursor:pointer;text-align:left;font-weight:600';
        open.onclick = () => handlers.current.onOpenTimeline?.(complaint); box.append(open);
        marker.bindPopup(box);
      }
    }
    const slat = Number(selectedPosition?.lat), slng = Number(selectedPosition?.lng);
    if (selectedPosition && valid(slat,slng)) {
      if (searchRadiusMeters > 0) {
        L.circle([slat,slng], { radius:searchRadiusMeters, interactive:false, color:'#00715e', weight:2,
          dashArray:'6 6', fillOpacity:0.055 }).addTo(layer).bringToBack();
      }
      const radius = Number(accuracyRadiusMeters);
      if (Number.isFinite(radius) && radius > 0) L.circle([slat,slng], { radius: Math.min(radius,500), color:'#00715e', fillOpacity:0.14 }).addTo(layer);
      L.circleMarker([slat,slng], { radius: 10, color:'#fff', weight:3, fillColor:'#00715e', fillOpacity:1 }).addTo(layer);
    }
    return () => { layer.remove(); };
  }, [map, complaints, selectable, selectedPosition, accuracyRadiusMeters, searchRadiusMeters, showHeatmap, showClusters, level, t]);

  return <div className={'relative isolate w-full overflow-hidden rounded-2xl border border-slate-200 ' + heightClass}>
    <div ref={root} className="w-full h-full isolate" />
    <div className="absolute top-3 right-3 z-[1000] bg-white rounded-md p-2 text-xs font-semibold text-slate-700 shadow">
      OpenStreetMap {onUseGoogle && <button type="button" className="ml-2 text-blue-700 underline" onClick={onUseGoogle}>Google Maps</button>}
    </div>
    {tileError && <div role="status" className="absolute top-16 left-3 right-3 z-[1000] rounded-md bg-white text-xs p-2 text-slate-700">{t('tilesError')}</div>}
  </div>;
}

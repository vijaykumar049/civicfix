import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import useGoogleMapsConfig from '../hooks/useGoogleMapsConfig';
import { hasGoogleMapsAuthFailed, loadGoogleMaps, subscribeMapsAuthFailure } from '../services/googleMapsLoader';
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from '../utils/mapMarkers';
import FallbackComplaintMap from './FallbackComplaintMap';
import ComplaintMarkersLayer from './map/ComplaintMarkersLayer';
import SelectedLocationLayer from './map/SelectedLocationLayer';

const MIN_STREET_ZOOM = 4;

function toCoordinates(latLng) {
  return {
    lat: Number(latLng.lat().toFixed(6)),
    lng: Number(latLng.lng().toFixed(6)),
  };
}

function resolveCenter(lat, lng) {
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return { lat: DEFAULT_MAP_CENTER.lat, lng: DEFAULT_MAP_CENTER.lng };
}

export default function ComplaintMap({
  complaints = [],
  center = [DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng],
  zoom = DEFAULT_MAP_ZOOM,
  heightClass = 'h-[480px]',
  showHeatmap = false,
  showClusters = true,
  selectable = false,
  selectedPosition = null,
  accuracyRadiusMeters = null,
  searchRadiusMeters = null,
  onSelectLocation = null,
}) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { status: configStatus, apiKey } = useGoogleMapsConfig();
  const [maps, setMaps] = useState(null);
  const [map, setMap] = useState(null);
  const [mapsError, setMapsError] = useState('');
  const [manualFallback, setManualFallback] = useState(false);
  const [hoverCoords, setHoverCoords] = useState(null);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const interactionRef = useRef({ selectable, onSelectLocation });
  interactionRef.current = { selectable, onSelectLocation };

  const centerLat = Number(center?.[0]);
  const centerLng = Number(center?.[1]);
  const zoomLevel = Number(zoom);

  // Resolve the Google Maps JavaScript API key, then load the script once.
  useEffect(() => {
    if (configStatus === 'loading') return undefined;
    if (configStatus !== 'ready' || !apiKey) {
      setMapsError('missing-key');
      return undefined;
    }

    let cancelled = false;
    loadGoogleMaps(apiKey)
      .then((googleMaps) => {
        if (cancelled) return;
        setMaps(googleMaps);
        setMapsError(hasGoogleMapsAuthFailed() ? 'auth-failed' : '');
      })
      .catch(() => {
        if (!cancelled) setMapsError('load-failed');
      });

    const unsubscribe = subscribeMapsAuthFailure(() => setMapsError('auth-failed'));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [configStatus, apiKey]);

  // Create the map instance once the API is available.
  useEffect(() => {
    if (!maps || mapsError || manualFallback || !containerRef.current) { mapRef.current = null; setMap(null); return undefined; }

    let instance = mapRef.current;
    if (!instance) {
      instance = new maps.Map(containerRef.current, {
        center: resolveCenter(centerLat, centerLng),
        zoom: Number.isFinite(zoomLevel) ? Math.max(MIN_STREET_ZOOM, zoomLevel) : DEFAULT_MAP_ZOOM,
        zoomControl: true,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        gestureHandling: 'greedy',
        backgroundColor: '#d4e5e0',
      });
      mapRef.current = instance;
    }

    const listeners = [
      instance.addListener('mousemove', (event) => {
        if (event.latLng) setHoverCoords(toCoordinates(event.latLng));
      }),
      instance.addListener('click', (event) => {
        if (!event.latLng) return;
        const coords = toCoordinates(event.latLng);
        setHoverCoords(coords);
        const { selectable: canSelect, onSelectLocation: handler } = interactionRef.current;
        if (canSelect && handler) handler(coords);
      }),
    ];

    setMap(instance);

    return () => {
      for (const listener of listeners) listener.remove();
    };
    // Map creation is intentionally tied to the API availability only; prop changes use the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, mapsError, manualFallback]);

  // Recenter whenever the requested center or zoom changes.
  useEffect(() => {
    if (!map) return;
    if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
      map.setCenter({ lat: centerLat, lng: centerLng });
    }
    if (Number.isFinite(zoomLevel)) {
      map.setZoom(Math.max(MIN_STREET_ZOOM, zoomLevel));
    }
  }, [map, centerLat, centerLng, zoomLevel]);

  const openTimeline = useCallback(
    (complaint) => {
      if (complaint?.complaintId) navigate(`/track/${complaint.complaintId}`);
    },
    [navigate]
  );

  const displayCoords = selectedPosition
    ? { lat: Number(selectedPosition.lat), lng: Number(selectedPosition.lng) }
    : hoverCoords || resolveCenter(centerLat, centerLng);

  if (mapsError || manualFallback) return <FallbackComplaintMap complaints={complaints} center={center} zoom={zoom}
    heightClass={heightClass} showHeatmap={showHeatmap} showClusters={showClusters} selectable={selectable}
    selectedPosition={selectedPosition} searchRadiusMeters={searchRadiusMeters} accuracyRadiusMeters={accuracyRadiusMeters} onSelectLocation={onSelectLocation}
    onOpenTimeline={openTimeline} onUseGoogle={manualFallback && !mapsError ? () => setManualFallback(false) : null} t={t} />;

  return (
    <div
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 relative bg-[#d4e5e0]`}
    >
      <div ref={containerRef} className="civicfix-map relative z-0 w-full h-full" />
      <button type="button" onClick={() => setManualFallback(true)} className="absolute top-3 right-3 z-[500] rounded-md bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow">Use OpenStreetMap</button>

      {map && maps && (
        <>
          {!selectable && (
            <ComplaintMarkersLayer
              map={map}
              maps={maps}
              complaints={complaints}
              showClusters={showClusters}
              showHeatmap={showHeatmap}
              t={t}
              onOpenTimeline={openTimeline}
            />
          )}
          {selectedPosition && (
            <SelectedLocationLayer
              map={map}
              maps={maps}
              selectedPosition={selectedPosition}
              accuracyRadiusMeters={accuracyRadiusMeters}
              searchRadiusMeters={searchRadiusMeters}
            />
          )}
        </>
      )}

      {!map && !mapsError && (
        <div className="pointer-events-none absolute inset-0 z-[400] grid place-items-center bg-[#d4e5e0]/70 text-xs font-semibold text-slate-600">
          {t('pleaseWait')}
        </div>
      )}

      {mapsError && (
        <div role="alert" className="notice error absolute inset-x-3 top-3 z-[401] text-xs">
          {t('mapUnavailable')}
        </div>
      )}

      <div className="pointer-events-none absolute bottom-6 left-2 z-[400] max-w-[93%] px-2.5 py-1 rounded-lg bg-slate-900/85 text-emerald-300 text-[11px] font-mono backdrop-blur-sm border border-white/10">
        {t('latitude')} {Number.isFinite(displayCoords.lat) ? displayCoords.lat.toFixed(6) : '—'} • {t('longitude')}{' '}
        {Number.isFinite(displayCoords.lng) ? displayCoords.lng.toFixed(6) : '—'}
      </div>
    </div>
  );
}

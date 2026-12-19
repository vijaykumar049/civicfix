import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LocateFixed, RotateCw, MapPin, Radio } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

function normalizeGeoPosition(pos) {
  const { latitude, longitude, accuracy } = pos.coords;
  if (![latitude, longitude, accuracy, pos.timestamp].every(Number.isFinite) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0 ||
      Math.abs(Date.now() - pos.timestamp) > 45000) {
    throw new Error('gpsFailed');
  }
  return {
    lat: +latitude.toFixed(6),
    lng: +longitude.toFixed(6),
    accuracyMeters: +accuracy.toFixed(1),
    capturedAt: new Date(pos.timestamp).toISOString(),
  };
}

function queryPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        try {
          resolve(normalizeGeoPosition(pos));
        } catch (err) {
          reject(err);
        }
      },
      (error) => reject(Object.assign(new Error(error.code === 1 ? 'gpsDenied' : 'gpsFailed'), { geoCode: error.code })),
      options
    );
  });
}

export async function getLiveFix({ force = false } = {}) {
  if (!window.isSecureContext) throw new Error('secureOnly');
  if (!navigator.geolocation) throw new Error('gpsFailed');
  try {
    return await queryPosition({
      enableHighAccuracy: true,
      timeout: force ? 8000 : 4500,
      maximumAge: force ? 0 : 15000,
    });
  } catch (err) {
    if (err.message === 'gpsDenied') throw err;
    // Fast Wi-Fi/network fallback when high-accuracy GPS times out indoors.
    return await queryPosition({
      enableHighAccuracy: false,
      timeout: 4500,
      maximumAge: force ? 5000 : 30000,
    });
  }
}

export function useLiveLocation({ autoTrack = true } = {}) {
  const [location, setLocation] = useState(null);
  const [status, setStatus] = useState('idle');
  const [errorMessage, setError] = useState('');
  const [isTracking, setIsTracking] = useState(false);
  const [permissionState, setPermissionState] = useState('prompt');
  const watchIdRef = useRef(null);
  const locationRef = useRef(null);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTracking(false);
  }, []);

  const startTracking = useCallback(() => {
    if (!window.isSecureContext || !navigator.geolocation || watchIdRef.current !== null) return;
    setIsTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        try {
          const next = normalizeGeoPosition(pos);
          locationRef.current = next;
          setLocation(next);
          setStatus('granted');
          setPermissionState('granted');
          setError('');
        } catch {
          // Ignore stale cached readings while waiting for a fresh fix.
        }
      },
      (error) => {
        if (error.code === 1) {
          stopTracking();
          locationRef.current = null;
          setLocation(null);
          setStatus('denied');
          setPermissionState('denied');
          setError('gpsDenied');
        } else if (!locationRef.current) {
          setError('gpsFailed');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 }
    );
  }, [stopTracking]);

  const captureFreshLocation = useCallback(async ({ maxCacheAgeMs = 20000, force = false } = {}) => {
    const cached = locationRef.current;
    const cachedAgeMs = cached?.capturedAt ? Date.now() - Date.parse(cached.capturedAt) : Infinity;
    if (!force && cached && Number.isFinite(cachedAgeMs) && cachedAgeMs >= -5000 && cachedAgeMs <= maxCacheAgeMs) {
      setStatus('granted');
      setPermissionState('granted');
      setError('');
      if (autoTrack) startTracking();
      return cached;
    }
    if (!cached) setStatus('requesting');
    setError('');
    try {
      const fresh = await getLiveFix({ force });
      locationRef.current = fresh;
      setLocation(fresh);
      setStatus('granted');
      setPermissionState('granted');
      if (autoTrack) startTracking();
      return fresh;
    } catch (error) {
      if (error.message === 'gpsDenied' || !locationRef.current) {
        stopTracking();
        locationRef.current = null;
        setLocation(null);
        setStatus('denied');
        if (error.message === 'gpsDenied') setPermissionState('denied');
        setError(error.message);
        throw error;
      }
      // Keep the recent live fix if a refresh attempt timed out transiently.
      const fallbackAge = locationRef.current?.capturedAt ? Date.now() - Date.parse(locationRef.current.capturedAt) : Infinity;
      if (fallbackAge >= 0 && fallbackAge <= (force ? Math.min(maxCacheAgeMs, 5000) : Math.min(maxCacheAgeMs, 45000))) {
        setStatus('granted');
        return locationRef.current;
      }
      setError(error.message);
      throw error;
    }
  }, [autoTrack, startTracking, stopTracking]);

  useEffect(() => {
    if (!autoTrack || !window.isSecureContext || !navigator.geolocation) return () => stopTracking();
    let active = true;
    let permStatus = null;
    const handlePermChange = () => {
      if (!active || !permStatus) return;
      setPermissionState(permStatus.state);
      if (permStatus.state === 'granted') {
        captureFreshLocation().catch(() => {});
      } else if (permStatus.state === 'denied') {
        stopTracking();
        locationRef.current = null;
        setLocation(null);
        setStatus('denied');
        setError('gpsDenied');
      }
    };
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((res) => {
        if (!active) return;
        permStatus = res;
        setPermissionState(res.state);
        if (res.state === 'granted') {
          captureFreshLocation().catch(() => {});
        }
        res.addEventListener?.('change', handlePermChange);
      }).catch(() => {
        if (active) setPermissionState('unsupported');
      });
    }
    return () => {
      active = false;
      permStatus?.removeEventListener?.('change', handlePermChange);
      stopTracking();
    };
  }, [autoTrack, captureFreshLocation, stopTracking]);

  const requestLocation = useCallback(() => captureFreshLocation({ force: true }).catch(() => null), [captureFreshLocation]);
  return {
    location,
    status,
    errorMessage,
    isTracking,
    permissionState,
    startTracking,
    stopTracking,
    captureFreshLocation,
    requestLocation,
    isGranted: !!location && status === 'granted',
  };
}
export function Coordinates({ position }) {
  const { t } = useLanguage();
  if (!Number.isFinite(position?.lat) || !Number.isFinite(position?.lng)) return null;
  return <div className="coords">
    <span>{t('latitude')} <strong>{position.lat.toFixed(6)}</strong></span>
    <span>{t('longitude')} <strong>{position.lng.toFixed(6)}</strong></span>
    {Number.isFinite(position.accuracyMeters) && <span>{t('accuracy')} <strong>±{Math.round(position.accuracyMeters)} m</strong></span>}
  </div>;
}
export default function LiveLocationGate({ location, status, errorMessage, isTracking, onRequestLocation, maxAccuracy = 50, disabled }) {
  const { t } = useLanguage();
  return <div className="stack">
    <div className="row"><h2 className="flex items-center gap-2"><MapPin size={20}/>{t('liveGps')}</h2>
      <button type="button" className="secondary" onClick={onRequestLocation} disabled={disabled || status === 'requesting'}>
        {location ? <RotateCw size={16}/> : <LocateFixed size={17}/>}
        {t(status === 'requesting' ? 'locating' : location ? 'refresh' : 'getLocation')}
      </button></div>
    {isTracking && location && (
      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <Radio size={15} className="animate-pulse"/>
        <span>{t('gpsTrackingActive')}</span>
      </div>
    )}
    {location ? <Coordinates position={location}/> : <p className="muted">{t('gpsNeed')}</p>}
    {errorMessage && <p role="alert" className="notice error">{t(errorMessage)}</p>}
    {location && (location.accuracyMeters > maxAccuracy || !location.accuracyMeters) && <p className="notice warning">{t('gpsWeak')}</p>}
  </div>;
}

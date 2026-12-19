import { useEffect, useState } from 'react';
import api from '../services/api';

const envKey = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
let configPromise = null;

function fetchMapsConfig() {
  if (!configPromise) {
    configPromise = api.get('/public/maps-config', { timeout: 8000 })
      .then(({ data }) => ({ apiKey: String(data?.apiKey || '').trim() }))
      .catch(() => ({ apiKey: '' }))
      .finally(() => { configPromise = null; });
  }
  return configPromise;
}

export default function useGoogleMapsConfig() {
  const [config, setConfig] = useState(() =>
    envKey ? { status: 'ready', apiKey: envKey } : { status: 'loading', apiKey: '' }
  );

  useEffect(() => {
    if (envKey) return undefined;
    let cancelled = false;
    fetchMapsConfig().then(({ apiKey }) => {
      if (cancelled) return;
      setConfig(apiKey ? { status: 'ready', apiKey } : { status: 'missing', apiKey: '' });
    });
    return () => { cancelled = true; };
  }, []);

  return config;
}

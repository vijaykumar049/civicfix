import React, { useEffect, useState } from 'react';
import api from '../services/api';

function protectedUpload(src) {
  if (typeof src !== 'string' || !src) return null;
  try {
    const backend = new URL(api.defaults.baseURL || '/api', window.location.origin);
    const url = new URL(src, backend.origin);
    if (url.origin !== backend.origin || !url.pathname.startsWith('/uploads/')) return null;
    return url.href;
  } catch { return null; }
}

export default function ProtectedImage({ src, alt = '', ...props }) {
  const protectedUrl = protectedUpload(src);
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!protectedUrl) return;
    const token = localStorage.getItem('civicfix_token');
    if (!token) return;
    const controller = new AbortController();
    let objectUrl;
    let active = true;
    (async () => {
      try {
        const response = await fetch(protectedUrl, {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Image unavailable');
        const blob = await response.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Invalid image response');
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ source: protectedUrl, url: objectUrl });
      } catch {
        if (active) setLoaded({ source: protectedUrl, url: null });
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [protectedUrl]);
  const imageSrc = protectedUrl
    ? (loaded?.source === protectedUrl ? loaded.url || undefined : undefined)
    : src;
  return <img {...props} src={imageSrc} alt={alt} />;
}

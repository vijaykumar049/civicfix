import React, { useEffect, useState } from 'react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';

function protectedUpload(src) {
  if (typeof src !== 'string' || !src) return null;
  try {
    const backend = new URL(api.defaults.baseURL || '/api', window.location.origin);
    const url = new URL(src, backend.origin);
    if (url.origin !== backend.origin || !url.pathname.startsWith('/uploads/')) return null;
    return url.href;
  } catch { return null; }
}

export default function ProtectedImage({ src, alt = '', className = '', style, onError, fallback, ...props }) {
  const { t } = useLanguage();
  const { user } = useAuth() || {};
  const accountId = user?.id || '';
  const protectedUrl = protectedUpload(src);
  const [loaded, setLoaded] = useState(null);
  const [failedSource, setFailedSource] = useState(null);
  const sourceKey = `${accountId}:${protectedUrl || src || ''}`;
  useEffect(() => {
    if (!protectedUrl) return;
    const token = localStorage.getItem('civicfix_token');
    if (!token) { setLoaded({ source: sourceKey, url: null }); return; }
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
        setLoaded({ source: sourceKey, url: objectUrl });
      } catch {
        if (active) setLoaded({ source: sourceKey, url: null });
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [protectedUrl, sourceKey]);
  const imageSrc = protectedUrl
    ? (loaded?.source === sourceKey ? loaded.url || undefined : undefined)
    : src;
  const failed = !src || failedSource === sourceKey || (protectedUrl && loaded?.source === sourceKey && !loaded.url);
  if (failed || !imageSrc) {
    if (fallback) return fallback;
    return <div role="img" aria-label={alt || t('photo')} style={style} className={`${className} flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs text-center`}>
      {t(failed ? 'photoUnavailable' : 'loadingPhoto')}
    </div>;
  }
  return <img {...props} className={className} style={style} src={imageSrc} alt={alt} onError={event => { setFailedSource(sourceKey); onError?.(event); }} />;
}

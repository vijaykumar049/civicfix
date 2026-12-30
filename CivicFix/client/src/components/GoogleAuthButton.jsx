import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

let scriptPromise;
let initializedClient;
let credentialHandler;

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(failed, 10000);
      function failed() {
        clearTimeout(timer);
        script.remove();
        scriptPromise = undefined;
        reject(new Error('Google Identity Services unavailable'));
      }
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onerror = failed;
      script.onload = () => {
        clearTimeout(timer);
        if (!window.google?.accounts?.id) return failed();
        resolve(window.google.accounts.id);
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export default function GoogleAuthButton({ signup, busy, onCredential }) {
  const { lang, t } = useLanguage();
  const mount = useRef(null);
  const [state, setState] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  // Google expects one initialization per page. Only a mounted citizen form can accept a credential.
  useEffect(() => {
    credentialHandler = busy ? null : onCredential;
    return () => { credentialHandler = null; };
  }, [onCredential, busy]);

  useEffect(() => {
    const target = mount.current;
    const controller = new AbortController();
    const { signal } = controller;
    let observer;
    setState('loading');

    async function setup() {
      // Render may be waking up. Retry this read once before showing a manual retry.
      const readConfig = timeout => api.get('/auth/google-config', { signal, timeout });
      const { data } = await readConfig(8000).catch(error => {
        if (signal.aborted || (error.response && error.response.status < 500)) throw error;
        return readConfig(25000);
      });
      if (signal.aborted) return;
      if (!data?.enabled || !data.clientId) return setState('googleNotConfigured');
      const google = await loadGoogleIdentity();
      if (signal.aborted) return;
      if (initializedClient !== data.clientId) {
        google.initialize({
          client_id: data.clientId,
          callback: response => credentialHandler?.(response?.credential),
        });
        initializedClient = data.clientId;
      }
      let previousWidth;
      function render() {
        const width = Math.min(400, target.clientWidth);
        if (!width || previousWidth === width || signal.aborted) return;
        previousWidth = width;
        target.replaceChildren();
        google.renderButton(target, {
          theme: 'outline', size: 'large', shape: 'rectangular', width, locale: lang,
          text: signup ? 'signup_with' : 'signin_with',
        });
        setState(target.childElementCount ? 'ready' : 'googleUnavailable');
      }
      render();
      if (window.ResizeObserver) {
        observer = new ResizeObserver(render);
        observer.observe(target);
      }
    }

    setup().catch(() => { if (!signal.aborted) setState('googleUnavailable'); });
    return () => {
      controller.abort();
      observer?.disconnect();
      target.replaceChildren();
    };
  }, [signup, lang, attempt]);

  return <div className="auth-google">
    <div className="google-slot" aria-busy={state === 'loading' || busy}>
      <div ref={mount} className="google-target" inert={busy ? '' : undefined} />
      {state !== 'ready' && <button type="button" className="google-placeholder" disabled>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.56c2.08-1.92 3.28-4.74 3.28-8.1Z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.56-2.77c-.99.66-2.25 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/>
          <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"/>
          <path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.05l3.66 2.84C6.71 7.29 9.14 5.36 12 5.36Z"/>
        </svg>{t(signup ? 'googleSignUp' : 'googleSignIn')}
      </button>}
    </div>
    {state !== 'ready' && state !== 'loading' && <p className="auth-hint" role="status">
      {t(state)}{' '}
      <button className="link" type="button" disabled={busy} onClick={() => setAttempt(v => v + 1)}>{t('retry')}</button>
    </p>}
    <div className="auth-divider">{t(signup ? 'emailSignup' : 'emailSignin')}</div>
  </div>;
}

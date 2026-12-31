import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { getButtonRenderer, googleConfig, listenForCredential, loadGoogleIdentity, publicClient } from '../services/googleIdentity';
import { LoaderCircle } from 'lucide-react';

export default function GoogleAuthButton({ signup, busy, onCredential }) {
  const { lang, t } = useLanguage();
  const mount = useRef(null);
  const [state, setState] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  const [clientId, setClientId] = useState(publicClient);
  useEffect(() => listenForCredential(busy ? null : onCredential), [onCredential, busy]);

  useEffect(() => {
    let current = true;
    // Even if Render is asleep, use the production ID immediately.
    // Other installations can still configure Google on the API alone.
    googleConfig().then(id => {
      if (current) setClientId(id || null);
    }).catch(() => {
      if (current && !publicClient) setState('googleUnavailable');
    });
    loadGoogleIdentity().catch(() => { if (current) setState('googleUnavailable'); });
    return () => { current = false; };
  }, [attempt]);

  useEffect(() => {
    if (clientId === null) { setState('googleNotConfigured'); return; }
    if (!clientId) return;
    const target = mount.current;
    let current = true;
    let observer, frameObserver, deadline;
    setState('loading');

    loadGoogleIdentity().then(identity => {
      if (!current) return;
      const google = getButtonRenderer(identity, clientId);
      let previousWidth;
      function render() {
        const width = Math.min(400, target.clientWidth);
        if (!width || previousWidth === width || !current) return;
        previousWidth = width;
        frameObserver?.disconnect();
        clearTimeout(deadline);
        target.replaceChildren();
        setState('loading');
        google.renderButton(target, {
          theme: 'outline', size: 'large', shape: 'rectangular', width, locale: lang,
          text: signup ? 'signup_with' : 'signin_with',
        });
        // The official SDK can expose a keyboard-ready button immediately,
        // before swapping in the personalised iframe on a slower connection.
        const frame = target.querySelector('iframe');
        const button = target.querySelector('button:enabled, [role=button][tabindex="0"]');
        if (button?.offsetWidth && button.offsetHeight) {
          setState('ready');
          return;
        }
        if (!frame) {
          setState('googleUnavailable');
          return;
        }
        function checkFrame() {
          if (!current || !target.contains(frame) || !frame.offsetWidth || !frame.offsetHeight) return;
          clearTimeout(deadline);
          frameObserver?.disconnect();
          setState('ready');
        }
        deadline = setTimeout(() => {
          if (current && target.contains(frame)) setState('googleUnavailable');
        }, 12000);
        if (window.ResizeObserver) {
          frameObserver = new ResizeObserver(checkFrame);
          frameObserver.observe(frame);
        }
        frame.addEventListener('load', checkFrame, { once: true });
        checkFrame();
      }
      render();
      if (window.ResizeObserver) {
        observer = new ResizeObserver(render);
        observer.observe(target);
      }
    }).catch(() => { if (current) setState('googleUnavailable'); });
    return () => {
      current = false;
      clearTimeout(deadline);
      frameObserver?.disconnect();
      observer?.disconnect();
      target.replaceChildren();
    };
  }, [signup, lang, attempt, clientId]);

  function retry() {
    setState('loading');
    if (!clientId) setClientId(publicClient);
    setAttempt(value => value + 1);
  }
  return <div className="auth-google">
    <div className="google-slot" aria-busy={state === 'loading' || busy}>
      <div ref={mount} className="google-target" inert={busy || state !== 'ready' ? '' : undefined} />
      {state === 'loading' && <div className="google-progress" role="status"><LoaderCircle className="animate-spin" size={18}/>{t('loadingGoogle')}</div>}
      {state !== 'loading' && state !== 'ready' && <button type="button" className="google-placeholder" disabled>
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
      <button className="link" type="button" disabled={busy} onClick={retry}>{t('retry')}</button>
    </p>}
    <div className="auth-divider">{t(signup ? 'emailSignup' : 'emailSignin')}</div>
  </div>;
}

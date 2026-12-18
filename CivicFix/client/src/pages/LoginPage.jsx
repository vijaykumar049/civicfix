import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, Navigate } from 'react-router-dom';
import { Mail, Eye, EyeOff, LockKeyhole, ArrowRight, UserRound, MapPin, ShieldCheck, ChevronDown } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Brand, LanguageSwitch } from '../components/Brand';
import api from '../services/api';

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('gis_load_failed')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('gis_load_failed'));
    document.head.appendChild(script);
  });
}

export default function LoginPage({ signup = false }) {
  const { role = 'citizen' } = useParams();
  const location = useLocation();
  const { login, loginWithGoogle, register } = useAuth();
  const { t, lang } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [googleClientId, setGoogleClientId] = useState('');
  const googleBtnRef = useRef(null);
  const isCitizen = role === 'citizen';
  const admin = role === 'admin';

  useEffect(() => {
    if (!isCitizen) {
      setGoogleClientId('');
      return undefined;
    }
    let active = true;
    api.get('/auth/google-config')
      .then(({ data }) => {
        if (active && data?.enabled && data?.clientId) {
          setGoogleClientId(data.clientId);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isCitizen]);

  useEffect(() => {
    if (!isCitizen || !googleClientId || !googleBtnRef.current) return undefined;
    let active = true;
    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !googleBtnRef.current || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (response) => {
            if (!response?.credential) return;
            setError('');
            setBusy(true);
            try {
              await loginWithGoogle(response.credential);
            } catch (err) {
              const status = err.response?.status;
              setError(status === 403 ? 'googleOnlyCitizen' : status === 429 ? 'tooMany' : 'googleFailed');
            } finally {
              setBusy(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        const width = Math.min(360, Math.max(240, googleBtnRef.current.parentElement?.clientWidth || 340));
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          width,
          text: signup ? 'signup_with' : 'continue_with',
          shape: 'rectangular',
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isCitizen, googleClientId, signup, loginWithGoogle]);

  if (!['citizen','officer','worker','admin'].includes(role)) return <Navigate to="/login" replace />;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    if (signup && fields.password !== fields.confirm) return setError('mismatch');
    if (signup && (fields.name.trim().length < 2 || !fields.city.trim() || fields.password.trim().length < 8 || new TextEncoder().encode(fields.password).length > 72)) return setError('invalidRegistration');
    setBusy(true);
    try {
      if (signup) await register({ name: fields.name.trim(), city: fields.city.trim(), email: fields.email.trim(), password: fields.password, preferredLanguage: lang });
      else await login(fields.email.trim(), fields.password, role);
    } catch (err) {
      const status = err.response?.status;
      setError(status === 409 ? 'existing' : status === 429 ? 'tooMany' : !status || status >= 500 ? 'unavailable' : signup ? 'invalidRegistration' : 'invalidLogin');
    } finally { setBusy(false); }
  }
  const field = (name, label, Icon, attrs) => <label className="auth-field">
    {t(label)}
    <span className="input-box"><Icon size={18} strokeWidth={1.8} />
      <input required name={name} {...attrs} />
      {name === 'password' && <button type="button" onClick={() => setVisible(v => !v)} aria-label={t(visible ? 'hidePassword' : 'showPassword')}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>}
    </span>
  </label>;
  return <main className="auth-page">
    <section className="auth-art">
      <Brand />
      <div className="art-message"><h2>{t('heroLine1')}<br/><em>{t('heroLine2')}</em></h2>
        <p>{t('heroCopy')}</p>
      </div>
      <img src="/cityscape.svg" alt="" className="cityscape" />
    </section>
    <section className="auth-side">
      <div className="auth-top"><div className="mobile-logo"><Brand /></div><LanguageSwitch /></div>
      <div className={'auth-form ' + (signup ? 'signup' : '')}>
        <h1>{t(signup ? 'createAccount' : admin ? 'adminSignIn' : role === 'citizen' ? 'welcomeBack' : role + 'SignIn')}</h1>
        <p className="auth-lede">{t(signup ? 'newAccountInfo' : admin ? 'adminInfo' : role === 'citizen' ? 'signInInfo' : 'staffInfo')}</p>
        <form key={role + signup} onSubmit={submit}>
          {signup && <div className="auth-pair">{field('name','fullName',UserRound,{autoComplete:'name', minLength:2, maxLength:120})}
            {field('city','cityLabel',MapPin,{autoComplete:'address-level2',maxLength:80})}</div>}
          {field('email','emailAddress',Mail,{type:'email',autoComplete:'username', placeholder:t('emailHint'), maxLength:254})}
          {field('password','passwordLabel',LockKeyhole,{type:visible ? 'text' : 'password',autoComplete:signup ? 'new-password' : 'current-password',placeholder:t(signup ? 'passwordRule' : 'passwordHint'),minLength:signup ? 8 : 1})}
          {signup && field('confirm','confirmPassword',LockKeyhole,{type:visible ? 'text' : 'password',autoComplete:'new-password',placeholder:t('repeatPassword')})}
          {error && <div className="notice error" role="alert">{t(error)}</div>}
          <button type="submit" className="primary auth-submit" disabled={busy}>{t(busy ? 'pleaseWait' : signup ? 'createAccount' : 'signIn')}<ArrowRight size={19}/></button>
        </form>
        {isCitizen && googleClientId && (
          <div className="mt-5 flex flex-col items-center gap-3">
            <div className="w-full flex items-center gap-3 text-xs uppercase tracking-wider text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              <span>{t('orContinueWith')}</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <div ref={googleBtnRef} className="min-h-[40px] flex justify-center" />
          </div>
        )}
        <div className="auth-link">
          {signup || role !== 'citizen' ? <>{signup && t('alreadyHaveAccount')} <Link state={location.state} to="/login">{t(signup ? 'signIn' : 'citizenSignIn')}</Link></>
          : <>{t('newUserPrompt')} <Link to="/signup" state={location.state}>{t('createAccount')}</Link></>}
        </div>
        {!signup && <div className="staff-links">
          {!admin && <Link to="/login/admin"><ShieldCheck size={16}/>{t('adminSignIn')}</Link>}
          <details><summary>{t('staffSignIn')}<ChevronDown size={14}/></summary><div>
            {['officer','worker'].map(r => <Link key={r} to={'/login/' + r} onClick={e => { e.currentTarget.closest('details').open = false; setError(''); }}>{t(r + 'SignIn')}</Link>)}
          </div></details>
        </div>}
      </div>
    </section>
  </main>;
}

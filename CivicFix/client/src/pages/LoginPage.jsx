import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, Navigate } from 'react-router-dom';
import { LoaderCircle, Mail, Eye, EyeOff, LockKeyhole, ArrowRight, UserRound, MapPin, Play, X, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import PortalGuide, { PortalHeader } from '../components/PortalGuide';
import GoogleAuthButton from '../components/GoogleAuthButton';
import PasswordResetForm from '../components/PasswordResetForm';

export default function LoginPage({ signup = false, recovery = false }) {
  const { role = 'citizen' } = useParams();
  const { t } = useLanguage();
  const [panel, setPanel] = useState('');
  if (!['citizen','officer','worker','admin'].includes(role)) return <Navigate to="/login" replace />;
  return <div className={'auth-page' + (signup ? ' is-signup' : '')}>
    <div className="portal-scene" aria-hidden="true">
      <img src="/riverfront.webp" fetchpriority="high" alt="" />
    </div>
    <PortalHeader role={role} show={setPanel} />
    <main className="auth-stage">
      <section className="art-message">
        <h2>{t('heroLine1')}<br/><em>{t('heroLine2')}</em></h2>
        <p>{t('heroCopy')}</p>
        <button className="guide-trigger" onClick={() => setPanel('guide')}>
          <span><Play size={13} fill="currentColor" strokeWidth={1.8}/></span>{t('howWorks')}
        </button>
      </section>
      <section className="auth-side">
        {recovery ? <PasswordResetForm /> : <LoginForm key={role + signup} role={role} signup={signup} />}
      </section>
    </main>
    {panel && <PortalGuide panel={panel} show={setPanel}/>}
  </div>;
}

function LoginForm({ role, signup }) {
  const location = useLocation();
  const { login, loginWithGoogle, register } = useAuth();
  const { t, lang } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const googleRequest = useRef(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => () => googleRequest.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const timeout = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timeout);
  }, [busy]);
  const isCitizen = role === 'citizen';
  const admin = role === 'admin';
  const tracking = location.state?.from?.match(/^\/track\/([a-z0-9-]{1,100})$/i)?.[1];
  const forgotLink = <Link className="link" to="/forgot-password" state={location.state}>{t('forgotPassword')}</Link>;

  async function signInWithGoogle(credential) {
    if (busy || googleRequest.current) return;
    if (!credential) return setError('googleFailed');
    setError('');
    const controller = new AbortController();
    googleRequest.current = controller;
    setBusy('google');
    try {
      await loginWithGoogle(credential, controller.signal);
    } catch (err) {
      if (controller.signal.aborted) return;
      const status = err.response?.status;
      setError(status === 403 ? 'googleOnlyCitizen' : status === 429 ? 'tooMany'
        : !status || status >= 500 ? 'unavailable' : 'googleFailed');
    } finally {
      googleRequest.current = null;
      setBusy(false);
      setSlow(false);
    }
  }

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
    } finally { setBusy(false); setSlow(false); }
  }
  const field = (name, label, Icon, attrs) => <div className="auth-field">
    <div className="auth-field-header">
      <label htmlFor={'auth-' + name}>{t(label)}</label>
      {name === 'password' && isCitizen && !signup && forgotLink}
    </div>
    <span className="input-box"><Icon size={18} strokeWidth={1.8} />
      <input required id={'auth-' + name} name={name} {...attrs} />
      {name === 'password' && <button type="button" onClick={() => setVisible(v => !v)} aria-label={t(visible ? 'hidePassword' : 'showPassword')}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>}
    </span>
  </div>;
  return <div className={'auth-form ' + (signup ? 'signup' : '')}>
    <h1>{t(signup ? 'createAccount' : admin ? 'adminSignIn' : role === 'citizen' ? 'welcomeBack' : role + 'SignIn')}</h1>
    <p className="auth-lede">{t(signup ? 'newAccountInfo' : admin ? 'adminInfo' : role === 'citizen' ? 'signInInfo' : 'staffInfo')}</p>
    {tracking && <div className="tracking-intent"><Search size={16}/><span>{t('trackId')} · {tracking}</span>
      <Link to={location.pathname} replace aria-label={t('cancel')}><X size={16}/></Link>
    </div>}
    {isCitizen && <GoogleAuthButton signup={signup} busy={Boolean(busy)} onCredential={signInWithGoogle} />}
    {busy && (slow || busy === 'google') && <div className="sign-in-progress" role="status">
      <LoaderCircle size={18} className="animate-spin" />{t(slow ? 'serverStarting' : 'checkingSignIn')}
      {busy === 'google' && slow && <button className="link" onClick={() => googleRequest.current?.abort()}>{t('cancel')}</button>}
    </div>}
    <form onSubmit={submit}>
      {signup && <div className="auth-pair">{field('name','fullName',UserRound,{autoComplete:'name', minLength:2, maxLength:120})}
        {field('city','cityLabel',MapPin,{autoComplete:'address-level2',maxLength:80})}</div>}
      {field('email','emailAddress',Mail,{type:'email',autoComplete:'username', placeholder:'name@example.com', maxLength:254})}
      {field('password','passwordLabel',LockKeyhole,{type:visible ? 'text' : 'password',autoComplete:signup ? 'new-password' : 'current-password',placeholder:t(signup ? 'passwordRule' : 'passwordHint'),minLength:signup ? 8 : 1})}
      {signup && field('confirm','confirmPassword',LockKeyhole,{type:visible ? 'text' : 'password',autoComplete:'new-password',placeholder:t('repeatPassword')})}
      {error && <div className="notice error" role="alert">{t(error)}</div>}
      <button type="submit" className="primary auth-submit" disabled={Boolean(busy)}>{t(busy ? 'pleaseWait' : signup ? 'createAccount' : 'signIn')}<ArrowRight size={19}/></button>
    </form>
    <div className="auth-link">
      {signup || role !== 'citizen' ? <>{signup && t('alreadyHaveAccount')} <Link state={location.state} to="/login">{t(signup ? 'signIn' : 'citizenSignIn')}</Link></>
      : <>{t('newUserPrompt')} <Link to="/signup" state={location.state}>{t('createAccount')}</Link></>}
    </div>
    {signup && <div className="auth-link signup-forgot">{forgotLink}</div>}
  </div>;
}

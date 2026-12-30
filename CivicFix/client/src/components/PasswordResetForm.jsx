import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Mail, KeyRound, LockKeyhole, Check } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

const steps = [
  ['forgotPassword', 'resetInfo', 'sendOtp'],
  ['checkEmail', 'otpInfo', 'verifyOtp'],
  ['resetPassword', 'resetRule', 'resetPassword'],
  ['passwordUpdated', 'signInAgain'],
];

export default function PasswordResetForm() {
  const { t } = useLanguage();
  const location = useLocation();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [resetToken, setToken] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, info, action] = steps[step];
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function submit(event, resend = false) {
    event.preventDefault();
    if (busy) return;
    const form = resend ? event.currentTarget.form : event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      if (step === 0 || resend) {
        const address = resend ? email : fields.get('email').trim();
        const { data } = await api.post('/auth/forgot-password', { email: address });
        setEmail(address);
        setSeconds(data.resendSeconds || 60);
        if (resend) form.reset();
        setStep(1);
      } else if (step === 1) {
        const { data } = await api.post('/auth/verify-reset-otp', { email, otp: fields.get('otp') });
        setToken(data.resetToken);
        setStep(2);
      } else {
        const newPassword = fields.get('newPassword');
        if (newPassword !== fields.get('confirm')) return setError('mismatch');
        if (newPassword.trim().length < 8 || new TextEncoder().encode(newPassword).length > 72) return setError('resetRule');
        await api.post('/auth/reset-password', { email, resetToken, newPassword });
        setToken('');
        setStep(3);
      }
    } catch (err) {
      const status = err.response?.status;
      setError(status === 429 ? 'tooMany' : status === 503 ? 'mailUnavailable' :
        status !== 400 ? 'unavailable' : ['emailHint', 'badOtp', 'resetExpired'][step]);
    } finally { setBusy(false); }
  }

  function field(name, label, Icon, attrs) {
    return <label className="auth-field">{t(label)}
      <span className="input-box"><Icon size={18}/><input name={name} required disabled={busy} {...attrs} /></span>
    </label>;
  }
  const password = { type: 'password', minLength: 8, autoComplete: 'new-password' };
  return <div className="auth-form reset-card">
    <ol className="reset-steps" aria-label={t('resetPassword')}>
      {[['emailAddress', Mail], ['otpLabel', KeyRound], ['newPassword', LockKeyhole]].map(([key, Icon], index) =>
        <li key={key} className={step >= index ? 'reached' : ''} aria-current={step === index ? 'step' : undefined}>
          <span>{step > index ? <Check size={17}/> : <Icon size={17}/>}</span><b className="sr-only">{t(key)}</b>
        </li>)}
    </ol>
    <h1 aria-live="polite">{t(title)}</h1>
    <p className="auth-lede">{t(info)}{step === 1 && <strong className="block break-all">{email}</strong>}</p>
    {step < 3 && <form key={step} onSubmit={submit}>
      {step === 0 && field('email', 'emailAddress', Mail, { type:'email', autoComplete:'email', defaultValue:email, maxLength:254 })}
      {step === 1 && field('otp', 'otpLabel', KeyRound, { inputMode:'numeric', pattern:'[0-9]{6}', maxLength:6, autoComplete:'one-time-code', autoFocus:true })}
      {step === 2 && <>
        {field('newPassword', 'newPassword', LockKeyhole, { ...password, autoFocus:true })}
        {field('confirm', 'confirmNewPassword', LockKeyhole, password)}
      </>}
      {error && <div role="alert" className="notice error">{t(error)}</div>}
      <button type="submit" className="primary auth-submit" disabled={busy}>{t(busy ? 'pleaseWait' : action)}<ArrowRight size={18}/></button>
      {step > 0 && <div className="auth-field-header">
        <button type="button" className="link" disabled={busy} onClick={() => { setError(''); setToken(''); setStep(0); }}>{t(step === 1 ? 'changeEmail' : 'requestOtp')}</button>
        {step === 1 && <button type="button" className="link" disabled={busy || seconds > 0} onClick={event => submit(event, true)}>
          {t('resendOtp')}{seconds > 0 && ' (' + seconds + ')'}
        </button>}
      </div>}
    </form>}
    <div className="auth-link"><Link className="link" to="/login" state={location.state} replace><ArrowLeft size={16}/>{t('backToSignIn')}</Link></div>
  </div>;
}

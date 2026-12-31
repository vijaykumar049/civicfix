import React, { useState } from 'react';
import { CheckCircle2, CircleAlert, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

// Keep credentials in the native inputs and only store the match result.
export default function PasswordFields({ signup, reset, busy, help }) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);
  const [match, setMatch] = useState(null);
  const create = signup || reset;
  const name = reset ? 'newPassword' : 'password';
  const type = visible ? 'text' : 'password';
  const capsState = event => setCaps(event.getModifierState('CapsLock'));
  const change = event => {
    if (!create) return;
    const fields = event.currentTarget.form.elements;
    setMatch(fields.confirm.value ? fields.confirm.value === fields[name].value : null);
  };
  const shared = {
    type, required:true, disabled:busy, minLength:create ? 8 : 1, onChange:change,
    autoComplete:create ? 'new-password' : 'current-password', autoCapitalize:'none', spellCheck:false,
    onKeyDown:capsState, onKeyUp:capsState, onBlur:() => setCaps(false),
  };
  return <>
    <div className="auth-field">
      <div className="auth-field-header">
        <label htmlFor={'auth-' + name}>{t(reset ? 'newPassword' : 'passwordLabel')}</label>
        {help}
      </div>
      <span className="input-box">
        <LockKeyhole size={18} strokeWidth={1.8}/>
        <input {...shared} name={name} id={'auth-' + name} autoFocus={reset}
          placeholder={t(create ? 'passwordRule' : 'passwordHint')} />
        <button type="button" aria-pressed={visible} disabled={busy} onClick={() => setVisible(v => !v)}
          aria-label={t(visible ? 'hidePassword' : 'showPassword')}>
          {visible ? <EyeOff size={18}/> : <Eye size={18}/>}
        </button>
      </span>
    </div>
    {create && <div className="auth-field">
      <label htmlFor="auth-confirm">{t(reset ? 'confirmNewPassword' : 'confirmPassword')}</label>
      <span className="input-box">
        <LockKeyhole size={18} strokeWidth={1.8}/>
        <input {...shared} name="confirm" id="auth-confirm" placeholder={t('repeatPassword')}
          aria-invalid={match === false} aria-describedby={match === null ? undefined : 'confirm-result'} />
      </span>
      {match !== null && <small role="status" id="confirm-result" className={'input-note' + (match ? '' : ' warning')}>
        {match ? <CheckCircle2 size={14}/> : <CircleAlert size={14}/>}{t(match ? 'matches' : 'mismatch')}
      </small>}
    </div>}
    {caps && !visible && <small className="input-note warning" role="status"><CircleAlert size={14}/>{t('capsOn')}</small>}
  </>;
}

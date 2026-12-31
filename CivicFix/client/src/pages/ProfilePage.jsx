import React, { useState } from 'react';
import { UserRound, LockKeyhole, ShieldCheck, Sun, Moon, KeyRound, MapPin } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api, { extractErrorMessage } from '../services/api';

export default function ProfilePage() {
  const { user, refreshMe, changePassword, addToast } = useAuth();
  const { lang, t, supportedLanguages, changeLanguage } = useLanguage();
  const { dark, toggleTheme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  async function save(e) {
    e.preventDefault(); setBusy(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api.put('/auth/profile', data);
      changeLanguage(data.preferredLanguage);
      await refreshMe(); addToast(t('saved'), 'success');
    } catch { addToast(t('unavailable'), 'error'); }
    finally { setBusy(false); }
  }
  async function updatePw(e) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      addToast(t('mismatch'), 'error');
      return;
    }
    if (newPassword === currentPassword) {
      addToast(t('passwordSameError'), 'error');
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      addToast(t('passwordUpdated'), 'success');
    } catch (err) {
      addToast(extractErrorMessage(err, t('unavailable')), 'error');
    } finally {
      setPwBusy(false);
    }
  }
  return <div className="page account-page">
    <div className="account-banner">
      <span className="badge-icon">{user.name.slice(0,1).toUpperCase()}</span>
      <div><h1>{user.name}</h1><p className="muted">{user.email}</p></div>
      {user.city && <span className="account-city"><MapPin size={16}/>{user.city}</span>}
    </div>
    <div className="grid-two">
    <form className="panel stack" onSubmit={save}>
      <h2 className="flex gap-2 items-center"><UserRound size={20}/>{t('profile')}</h2>
      <label className="field">{t('fullName')}<input autoComplete="name" name="name" defaultValue={user.name} required minLength={2} maxLength={120}/></label>
      <label className="field">{t('emailAddress')}<input className="readonly" readOnly autoComplete="email" value={user.email}/></label>
      <label className="field">{t('phoneOptional')}<input autoComplete="tel" name="phone" type="tel" defaultValue={user.phone} maxLength={30}/></label>
      <label className="field">{t('cityLabel')}<input autoComplete="address-level2" name="city" defaultValue={user.city} required maxLength={80}/></label>
      <label className="field">{t('preferredLang')}<select key={lang} name="preferredLanguage" defaultValue={lang}>
        {supportedLanguages.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}</select></label>
      <button className="primary" disabled={busy}>{t(busy ? 'pleaseWait' : 'save')}</button>
    </form>
    <div className="stack">
      <section className="panel stack">
        <h2 className="flex gap-2 items-center"><KeyRound size={20}/>{t('accountSettings')}</h2>
        <div className="row"><span className="muted">{t('signInMethod')}</span>
          <strong>{t(user.authProvider === 'google' ? 'googleAccess' : 'emailAccess')}</strong>
        </div>
        {user.authProvider === 'google' && <p className="muted">{t('googleAccessHelp')}</p>}
        <div className="row"><span className="muted">{t('appearance')}</span>
          <div className="tabs" role="group" aria-label={t('appearance')}>
            <button aria-pressed={!dark} onClick={() => dark && toggleTheme()}><Sun size={16}/>{t('lightMode')}</button>
            <button aria-pressed={dark} onClick={() => !dark && toggleTheme()}><Moon size={16}/>{t('darkMode')}</button>
          </div>
        </div>
      </section>
    {user.authProvider !== 'google' && (
      <form className="panel stack" onSubmit={updatePw}>
        <h2 className="flex gap-2 items-center"><LockKeyhole size={20}/>{t('changePasswordTitle')}</h2>
        <input type="text" className="sr-only" tabIndex={-1} readOnly value={user.email} autoComplete="username" aria-label={t('emailAddress')}/>
        <label className="field">{t('currentPassword')}<input type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} disabled={pwBusy}/></label>
        <label className="field">{t('newPassword')}<input type="password" autoComplete="new-password" required minLength={8} placeholder={t('passwordRule')} value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={pwBusy}/></label>
        <label className="field">{t('confirmNewPassword')}<input type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={pwBusy}/></label>
        <button className="secondary" disabled={pwBusy}><ShieldCheck size={17}/>{t(pwBusy ? 'pleaseWait' : 'changePasswordTitle')}</button>
      </form>
    )}
    </div>
    </div>
  </div>;
}

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api, { extractErrorMessage } from '../services/api';

export default function ProfilePage() {
  const { user, refreshMe, changePassword, addToast } = useAuth();
  const { lang, t, supportedLanguages, changeLanguage } = useLanguage();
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
  return <div className="page" style={{ maxWidth: 670 }}>
    <h1>{t('profile')}</h1>
    <form className="panel stack" onSubmit={save}>
      <label className="field">{t('fullName')}<input name="name" defaultValue={user.name} required minLength={2} maxLength={120}/></label>
      <label className="field">{t('emailAddress')}<input readOnly value={user.email}/></label>
      <label className="field">{t('phoneOptional')}<input name="phone" type="tel" defaultValue={user.phone} maxLength={30}/></label>
      <label className="field">{t('cityLabel')}<input name="city" defaultValue={user.city} required maxLength={80}/></label>
      <label className="field">{t('preferredLang')}<select key={lang} name="preferredLanguage" defaultValue={lang}>
        {supportedLanguages.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}</select></label>
      <button className="primary" disabled={busy}>{t(busy ? 'pleaseWait' : 'save')}</button>
    </form>
    {user.authProvider !== 'google' && (
      <form className="panel stack" onSubmit={updatePw}>
        <h2>{t('changePasswordTitle')}</h2>
        <label className="field">{t('currentPassword')}<input type="password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} disabled={pwBusy}/></label>
        <label className="field">{t('newPassword')}<input type="password" required minLength={8} placeholder={t('passwordRule')} value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={pwBusy}/></label>
        <label className="field">{t('confirmNewPassword')}<input type="password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={pwBusy}/></label>
        <button className="secondary" disabled={pwBusy}>{t(pwBusy ? 'pleaseWait' : 'changePasswordTitle')}</button>
      </form>
    )}
  </div>;
}

import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Brand, LanguageSwitch } from '../components/Brand';
import { extractErrorMessage } from '../services/api';

export default function ForcePasswordChangePage() {
  const { user, changePassword, logout, addToast } = useAuth();
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (newPassword !== confirmPassword) {
      setError(t('mismatch'));
      return;
    }
    if (newPassword === currentPassword) {
      setError(t('passwordSameError'));
      return;
    }
    if (newPassword.trim().length < 8 || new TextEncoder().encode(newPassword).length > 72) {
      setError(t('passwordRule'));
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      addToast(t('passwordUpdated'), 'success');
    } catch (err) {
      setError(extractErrorMessage(err, t('unavailable')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" style={{ maxWidth: 520, minHeight: '100dvh', alignContent: 'center' }}>
      <div className="row">
        <Brand />
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <button type="button" className="secondary" onClick={logout}>
            <LogOut size={16} />
            {t('signOut')}
          </button>
        </div>
      </div>

      <section className="panel stack">
        <div className="flex items-center gap-3">
          <span className="badge-icon">
            <KeyRound size={24} />
          </span>
          <div>
            <h1 style={{ fontSize: '22px' }}>{t('changeTempPassword')}</h1>
            <p className="muted text-xs">
              {user.name} ({user.email}) · <span className="capitalize">{user.role}</span>
            </p>
          </div>
        </div>

        <div className="notice warning">
          <ShieldAlert size={18} />
          <span>{t('tempPasswordInfo')}</span>
        </div>

        <form className="stack" onSubmit={submit}>
          <label className="field">
            {t('currentPassword')}
            <div className="input-box">
              <input
                type={showCurrent ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={t(showCurrent ? 'hidePassword' : 'showPassword')}
              >
                {showCurrent ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <label className="field">
            {t('newPassword')}
            <div className="input-box">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={t('passwordRule')}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={t(showNew ? 'hidePassword' : 'showPassword')}
              >
                {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <label className="field">
            {t('confirmNewPassword')}
            <div className="input-box">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={busy}
              />
            </div>
          </label>

          {error && (
            <div className="notice error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="primary" disabled={busy}>
            <KeyRound size={18} />
            {t(busy ? 'pleaseWait' : 'updatePassword')}
          </button>
        </form>
      </section>
    </main>
  );
}

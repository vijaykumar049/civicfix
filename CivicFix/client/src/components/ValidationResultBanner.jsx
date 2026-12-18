import React, { useState } from 'react';
import { ShieldCheck, CircleAlert, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

export default function ValidationResultBanner({ validationResult: vr, complaintId, canAppeal, onAppealed, onToast }) {
  const { t, lang } = useLanguage();
  const [text,setText] = useState('');
  const [busy,setBusy] = useState(false);
  if (!vr?.status) return null;
  const ok = ['AUTO_APPROVED','MANUALLY_APPROVED'].includes(vr.status);
  const pending = vr.appeal?.status === 'Pending';
  async function explain(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await api.post('/complaints/' + complaintId + '/appeal', { reason:text.trim() });
      setText(''); onToast?.(t('replySent'),'success'); onAppealed?.();
    } catch { onToast?.(t('unavailable'),'error'); }
    finally { setBusy(false); }
  }
  return <div className="stack">
    <div className={'notice ' + (ok ? '' : vr.status === 'REJECTED' ? 'error' : 'warning')}>
      {ok ? <ShieldCheck size={22}/> : <CircleAlert size={22}/>}
      <div><strong>{t(vr.status)}</strong>
        {vr.reviewerNote && <p>{vr.reviewerNote}</p>}
        {!ok && vr.status !== 'REJECTED' && <p>{t('pendingInfo')}</p>}
      </div>
    </div>
    {pending && <p className="muted">{t('replySent')} · {vr.appeal.reason}</p>}
    {vr.checks?.length > 0 && <details open={!canAppeal} className="text-sm">
      <summary className="cursor-pointer font-bold">{t('checks')} · {vr.trustScore}/100</summary>
      <ul className="space-y-3 mt-4">{vr.checks.map((c,i) => <li key={i} className="flex items-start gap-2">
        {c.passed ? <CheckCircle2 className="text-emerald-600 mt-0.5" size={17}/> : <CircleAlert className="text-amber-600 mt-0.5" size={17}/>}
        <div><strong>{t(c.name)}</strong> · {t(c.passed ? 'pass' : 'flag')}
          {(lang === 'en' || !canAppeal) && <p className="text-xs muted mt-1">{c.details}</p>}
        </div></li>)}</ul>
      <p className="mt-4 text-xs muted">{t('limitations')}</p>
    </details>}
    {canAppeal && !ok && !pending && <form className="stack" onSubmit={explain}>
      <label className="field">{t('explanation')}<textarea value={text} required maxLength={1000} rows={3} onChange={e=>setText(e.target.value)}/></label>
      <button type="submit" disabled={busy || !text.trim()} className="secondary">{t('sendReply')}</button>
    </form>}
  </div>;
}

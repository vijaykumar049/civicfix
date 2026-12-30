import React from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ShieldCheck, ShieldAlert, AlertTriangle, CheckCircle2, ScanSearch } from 'lucide-react';

// Older records can have schema defaults without a completed image check.
export function imageCheck(verification) {
  if (!verification?.verificationStatus || !Number.isFinite(verification.authenticityScore) ||
      !(verification.explanation || verification.signals?.length)) return null;
  return { status:verification.verificationStatus, score:Math.round(verification.authenticityScore * 100) };
}

export default function ImageVerificationCard({ verification }) {
  const { t } = useLanguage();
  if (!verification) return null;
  const result = imageCheck(verification);
  if (!result) return <p className="muted">{t('noCheck')}</p>;
  const { score:scorePct, status } = result;
  const likelihood = verification.aiGeneratedLikelihood || '—';

  const badgeStyle =
    status === 'Authentic'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : status === 'Needs Review'
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
      : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300';

  const Icon =
    status === 'Authentic' ? ShieldCheck : status === 'Needs Review' ? AlertTriangle : ShieldAlert;

  return (
    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/60 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <ScanSearch className="w-4 h-4 text-[var(--primary)]" />
          {t('photoCheck')}
        </div>
        <span className={`px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1 ${badgeStyle}`}>
          <Icon className="w-3.5 h-3.5" />
          {status} ({scorePct}%)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
          <div className="text-[10px] text-slate-500">AI-Generated Risk</div>
          <div className="font-semibold">{likelihood}</div>
        </div>
        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700">
          <div className="text-[10px] text-slate-500">Duplicate Photo Check</div>
          <div className="font-semibold">{verification.isDuplicateImage ? 'Reused Photo Flagged' : 'Unique Upload'}</div>
        </div>
        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 col-span-2 sm:col-span-1">
          <div className="text-[10px] text-slate-500">Officer Decision</div>
          <div className="font-semibold">{verification.officerReviewStatus || 'Pending'}</div>
        </div>
      </div>

      {verification.explanation && (
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{verification.explanation}</p>
      )}

      {verification.signals?.length > 0 && (
        <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
          {verification.signals.map((sig, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" />
              <span>{sig}</span>
            </li>
          ))}
        </ul>
      )}

      {verification.officerReviewNote && (
        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200">
          <strong>Officer Verification Note:</strong> {verification.officerReviewNote}
        </div>
      )}
    </div>
  );
}

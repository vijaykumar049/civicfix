import React from 'react';
import { CheckCircle2, Clock, Wrench, UserCheck, FileText, RotateCcw } from 'lucide-react';

const STAGES = [
  { key: 'Submitted', label: 'Submitted', icon: FileText },
  { key: 'Under Review', label: 'Under Review', icon: Clock },
  { key: 'Assigned', label: 'Assigned', icon: UserCheck },
  { key: 'In Progress', label: 'In Progress', icon: Wrench },
  { key: 'Resolved', label: 'Resolved', icon: CheckCircle2 },
  { key: 'Citizen Verified', label: 'Citizen Verified', icon: CheckCircle2 },
];

export default function StatusTimeline({ currentStatus, history = [] }) {
  const isReopened = currentStatus === 'Reopened';
  const currentIdx = isReopened ? 2 : STAGES.findIndex((s) => s.key === currentStatus);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const completed = idx <= currentIdx;
          const active = idx === currentIdx && !isReopened;
          return (
            <div
              key={stage.key}
              className={`p-3 rounded-xl border transition-all ${
                active
                  ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/50 shadow-sm'
                  : completed
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 opacity-60'
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon
                  className={`w-4 h-4 ${
                    active ? 'text-[#2563EB]' : completed ? 'text-[#10B981]' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-semibold">{stage.label}</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                {active ? 'Current Stage' : completed ? 'Completed' : 'Pending'}
              </div>
            </div>
          );
        })}
      </div>

      {isReopened && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-medium">
          <RotateCcw className="w-4 h-4" />
          Complaint was Reopened by the citizen for follow-up inspection.
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-2 pt-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Activity Log</h4>
          <div className="space-y-2 border-l-2 border-slate-200 dark:border-slate-700 pl-4 ml-2">
            {history.map((h) => (
              <div key={h._id} className="relative text-xs">
                <div className="w-2.5 h-2.5 rounded-full bg-[#2563EB] absolute -left-[21px] top-1" />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{h.toStatus}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">
                    {h.changedByName} ({h.changedByRole})
                  </span>
                  <span className="text-slate-400 ml-auto">
                    {new Date(h.createdAt).toLocaleString()}
                  </span>
                </div>
                {h.note && <p className="text-slate-600 dark:text-slate-300 mt-0.5">{h.note}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

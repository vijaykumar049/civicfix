import React from 'react';
import {
  CheckCircle2, ClipboardList, Clock3, FileCheck2, Inbox, ScanSearch, Search,
  UserCheck, Wrench, XCircle,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const stages = {
  submitted: ['Submitted', 'Under Review'],
  approved: ['Approved', 'Verified'],
  assigned: ['Assigned'],
  progress: ['In Progress', 'Reopened'],
  current: ['Assigned', 'In Progress', 'Reopened'],
  pending: ['Pending Verification'],
  resolved: ['Resolved', 'Citizen Verified'],
  reopened: ['Reopened'],
  rejected: ['Rejected'],
  acknowledge: ['Approved', 'Verified'],
  working: ['In Progress'],
  active: ['Approved', 'Verified', 'Assigned', 'In Progress', 'Reopened'],
};
const icons = {
  all: ClipboardList, submitted: Inbox, approved: FileCheck2, assigned: UserCheck,
  current: Wrench, progress: Wrench, working: Wrench, acknowledge: Clock3,
  pending: ScanSearch, resolved: CheckCircle2, rejected: XCircle,
};

export function filterCases(items, stage, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (stages[stage] && !stages[stage].includes(item.status)) return false;
    if (!words.length) return true;
    const text = [item.complaintId, item.title, item.category, item.wardName, item.wardId?.name,
      item.city, item.assignedWorkerId?.name, item.requiredWorkerType, item.status,
      item.priority, item.location?.address].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export function QueueStats({ items, value, onChange, loading }) {
  const { t } = useLanguage();
  return (
    <div className="staff-stats">
      {items.map(([key, label, count]) => {
        const Icon = icons[key];
        return (
          <button key={key} type="button" className="civic-card" data-stage={key}
            aria-pressed={key === value} onClick={() => onChange(key)}>
            <Icon size={18} aria-hidden="true" />
            <strong>{loading ? '…' : count ?? 0}</strong>
            <span>{t(label)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function QueueToolbar({ title, count, query, onSearch, items, value, onChange }) {
  const { t } = useLanguage();
  return (
    <div className="queue-toolbar">
      <div className="row">
        <h2 aria-live="polite">{t(title)} <span>({count})</span></h2>
        <label className="queue-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label={t('staffFind')} placeholder={t('staffFind')}
            value={query} onChange={event => onSearch(event.target.value)} />
        </label>
      </div>
      <div className="queue-filters">
        {items.map(([key, label]) => (
          <button type="button" key={key} aria-pressed={value === key}
            onClick={() => onChange(key)}>{t(label)}</button>
        ))}
      </div>
    </div>
  );
}

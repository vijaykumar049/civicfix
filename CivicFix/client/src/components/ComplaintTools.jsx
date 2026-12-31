import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, ChevronRight, Construction, Droplets, Lightbulb, MapPin, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import ProtectedImage from './ProtectedImage';

export function useMyComplaints() {
  const { user, revision } = useAuth();
  const [reports, setReports] = useState([]);
  const [state, setState] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (user.role !== 'citizen') return;
    const controller = new AbortController();
    api.get('/complaints/my', { signal: controller.signal })
      .then(({ data }) => { setReports(data.complaints); setState('ready'); })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [user.id, user.role, revision, attempt]);
  return { reports, state, retry: () => { setState('loading'); setAttempt(n => n + 1); } };
}

// Only the signed-in user's own report IDs are saved, never photos or locations.
export function usePins() {
  const { user, addToast } = useAuth();
  const { t } = useLanguage();
  const key = 'civicfix_pins_' + user.id;
  const [pins, setPins] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      return Array.isArray(stored) ? stored : [];
    } catch { return []; }
  });
  function togglePin(id) {
    const next = pins.includes(id) ? pins.filter(item => item !== id) : [id, ...pins];
    setPins(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { addToast(t('pinSessionOnly'), 'warning'); }
  }
  return { pins, togglePin };
}

export function filterReports(items, query, order, t, pins = []) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const pinned = new Set(pins);
  return items.filter(c => {
    const text = [c.complaintId, c.title, c.category, t(c.category), c.address, c.wardName, c.city, c.status, t(c.status)].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a,b) => {
    const pinDiff = Number(pinned.has(b.complaintId)) - Number(pinned.has(a.complaintId));
    if (pinDiff) return pinDiff;
    if (order === 'popular' && a.supportCount !== b.supportCount) return (b.supportCount || 0) - (a.supportCount || 0);
    return (new Date(b.createdAt) - new Date(a.createdAt)) * (order === 'oldest' ? -1 : 1);
  });
}

export function ReportFilters({ query, setQuery, order, setOrder, children, popular }) {
  const { t } = useLanguage();
  return <div className="report-filters">
    <label className="search-box"><Search size={18} />
      <input type="search" aria-label={t('reportSearch')} placeholder={t('reportSearch')} value={query}
        onChange={event => setQuery(event.target.value)} maxLength={150} />
    </label>
    {children}
    <label className="sort-control"><ArrowUpDown size={16} />
      <select aria-label={t('sortBy')} value={order} onChange={event => setOrder(event.target.value)}>
        {(popular ? ['newest','popular','oldest'] : ['newest','oldest']).map(key => <option value={key} key={key}>{t(key)}</option>)}
      </select>
    </label>
  </div>;
}

export function ReportStatus({ report }) {
  const { t } = useLanguage();
  const review = report.validationResult?.status;
  const rejected = report.status === 'Rejected' || review === 'REJECTED';
  const attention = review === 'MORE_INFO_REQUESTED';
  const tone = rejected ? 'bad' : attention || report.status === 'Under Review' ? 'pending'
    : ['Resolved', 'Citizen Verified'].includes(report.status) ? 'done' : 'working';
  return <span className={'chip ' + tone}>{t(attention ? 'attention' : rejected ? 'rejected' : report.status)}</span>;
}

export function CategorySymbol({ category, size = 20 }) {
  const kind = /Water|Drainage/.test(category) ? 'water' : /light/.test(category) ? 'lights'
    : /Garbage|sanitation/.test(category) ? 'waste' : 'roads';
  const Icon = { water:Droplets, lights:Lightbulb, waste:Trash2, roads:Construction }[kind];
  return <span className={'issue-symbol ' + kind} aria-hidden="true"><Icon size={size}/></span>;
}

export function ComplaintLink({ report }) {
  const { lang, t } = useLanguage();
  const { complaintId, createdAt, title, category, wardName, city, images } = report;
  return <Link className="complaint-link" to={'/track/' + encodeURIComponent(complaintId)}>
    <span className="report-thumb"><ProtectedImage src={images?.[0]?.url} alt={t(category)} fallback={<CategorySymbol category={category} size={24}/>} /></span>
    <div className="report-copy">
      <small>{complaintId} · {new Date(createdAt).toLocaleDateString(lang+'-IN', {day:'numeric',month:'short',year:'numeric'})}</small>
      <h3>{title}</h3>
      <small><MapPin size={13}/>{[wardName, city].filter(Boolean).join(', ') || t(category)}</small>
    </div>
    <ReportStatus report={report} /><ChevronRight className="report-arrow" size={19}/>
  </Link>;
}

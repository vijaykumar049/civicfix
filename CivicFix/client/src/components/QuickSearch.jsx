import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Camera, ClipboardList, Search, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import labels from '../context/labels.json';

export default function QuickSearch({ links, citizen, onClose }) {
  const dialog = useRef(null);
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const value = query.trim().toLowerCase();
  const entries = [...links, ['/profile', 'profile']].map(([path, key]) => ({ path, label:t(key), Icon:ArrowUpRight }));
  if (citizen && pathname !== '/report' && value) {
    for (const category of Object.keys(labels.categories.hi)) {
      entries.push({ path:'/report?category=' + encodeURIComponent(category), label:t('reportShort') + ' · ' + t(category), keyword:category, Icon:Camera });
    }
  }
  const matches = entries.filter(item => (item.label + ' ' + (item.keyword || item.path)).toLowerCase().includes(value));
  if (/^cfx-[a-z0-9-]+$/.test(value)) {
    matches.unshift({ path:'/track/' + value.toUpperCase(), label:t('navTrack') + ' · ' + value.toUpperCase(), Icon:ClipboardList });
  }
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  function submit(e) {
    e.preventDefault();
    if (matches.length) { onClose(); navigate(matches[0].path); }
  }
  return <dialog ref={dialog} aria-label={t('quickFind')} className="quick-dialog" onCancel={onClose}
    onClick={e => { if (e.target === dialog.current) onClose(); }}>
    <div>
      <form onSubmit={submit}>
        <Search size={20}/>
        <input autoFocus type="search" value={query} maxLength={100} placeholder={t('jumpSearch')} aria-label={t('jumpSearch')}
          onChange={e => setQuery(e.target.value)}/>
        <button type="button" className="icon-btn" aria-label={t('close')} onClick={onClose}><X size={19}/></button>
      </form>
      <div className="quick-results">
        {!matches.length && <p className="muted p-3" role="status">{t('noResults')}</p>}
        {matches.map(({path, label, Icon}) => <Link key={path} to={path} onClick={onClose}>
          <Icon size={17}/>{label}
        </Link>)}
      </div>
    </div>
  </dialog>;
}

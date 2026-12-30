import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCheck, ChevronDown, Map, MapPinned, Settings2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import useAreas from '../hooks/useAreas';
import { ReportStatus } from './ComplaintTools';

function getSelection(key) {
  try {
    const area = JSON.parse(localStorage.getItem(key));
    if (typeof area?.city === 'string' && typeof area.ward === 'string' &&
        (!area.since || Number.isFinite(Date.parse(area.since)))) return area;
  } catch { /* Private browsing or expired settings. */ }
  return null;
}

function AreaPicker({ selected, save, cancel }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { areas, error, retry } = useAreas();
  const [city, setCity] = useState(selected?.city || user.city || '');
  const [ward, setWard] = useState(selected?.ward || '');
  const location = areas?.find(area => area.city === city) || areas?.[0];
  const choice = location?.wards.includes(ward) ? ward : '';
  if (error) return <div className="row"><p className="muted">{t('unavailable')}</p>
    <button className="link" onClick={retry}>{t('retry')}</button></div>;
  if (!areas) return <div className="skeleton h-14" aria-label={t('pleaseWait')}/>;
  if (!location) return <p>{t('noAreas')}</p>;
  return <form className="area-picker" onSubmit={event => { event.preventDefault(); save({ city:location.city, ward:choice }); }}>
    <label className="field">{t('cityLabel')}
      <select value={location.city} onChange={e => { setCity(e.target.value); setWard(''); }}>
        {areas.map(a => <option key={a.city}>{a.city}</option>)}
      </select>
    </label>
    <label className="field">{t('ward')}
      <select value={choice} onChange={e => setWard(e.target.value)}>
        <option value="">{t('allWards')}</option>
        {location.wards.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    <button type="submit" className="primary">{t('saveArea')}<ArrowRight size={17}/></button>
    <div className="row">
      <small>{t('areaDevice')}</small>
      {selected && <button type="button" className="link" onClick={() => save(null)}>{t('forgetArea')}</button>}
      <button type="button" className="link" onClick={cancel}>{t('cancel')}</button>
    </div>
  </form>;
}

export default function AreaUpdates() {
  const { user, revision, addToast } = useAuth();
  const { t, lang } = useLanguage();
  const key = 'civicfix_area_' + user.id;
  const [selected, setSelected] = useState(() => getSelection(key));
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [digest, setDigest] = useState(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  function store(value) {
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
    } catch { addToast(t('storageError'), 'warning'); }
  }
  function save(area) {
    store(area);
    setSelected(area);
    setDigest(null);
    setFailed(false);
    setEditing(false);
    setExpanded(Boolean(area));
  }
  function markSeen() {
    const next = { ...selected, since:digest.asOf };
    store(next);
    setSelected(next);
    setDigest(current => ({ ...current, changed:0 }));
  }

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    api.get('/complaints/area-updates', { params:selected, signal:controller.signal })
      .then(({data}) => {
        setDigest(data);
        setFailed(false);
        if (!selected.since) {
          // The API clock is used so device clock differences never hide new updates.
          const first = { ...selected, since:data.asOf };
          store(first);
          setSelected(first);
        }
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [selected, revision, reload]);

  const mapUrl = selected && '/map?' + new URLSearchParams({ city:selected.city, ...(selected.ward && { ward:selected.ward }) });
  return <section className="panel area-updates">
    <div className="area-bar">
      <span className="badge-icon"><MapPinned size={21}/></span>
      <div className="flex-1 min-w-0">
        <h2>{t('areaUpdates')}</h2>
        <p className="muted">{selected ? [selected.ward, selected.city].filter(Boolean).join(', ') : t('areaHint')}</p>
      </div>
      {!editing && selected && <button className="link area-toggle" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>
        {digest?.changed > 0 && <span className="area-count">{digest.changed}</span>}
        {t(digest?.changed ? 'changesSince' : 'recentChanges')}<ChevronDown size={17}/>
      </button>}
      <button className={selected || editing ? 'icon-btn' : 'secondary'} onClick={() => setEditing(value => !value)}
        aria-label={t(editing ? 'close' : selected ? 'changeArea' : 'chooseArea')}
        title={t(editing ? 'close' : selected ? 'changeArea' : 'chooseArea')} aria-expanded={editing}>
        {editing ? <X size={19}/> : selected ? <Settings2 size={19}/> : <>{t('chooseArea')}<ArrowRight size={16}/></>}
      </button>
    </div>
    {editing ? <AreaPicker selected={selected} save={save} cancel={() => setEditing(false)}/> :
      selected && expanded && <div className="area-details">
        {failed ? <div className="notice error row" role="alert">{t('unavailable')}
          <button onClick={() => {setFailed(false); setReload(n => n + 1);}}>{t('retry')}</button></div> :
          !digest ? <div className="skeleton h-20"/> : <>
            <div className="row">
              <div className="flex flex-wrap gap-2">
                <span className="chip">{t('areaCount')} · {digest.total}</span>
                <span className="chip working">{t('active')} · {digest.active}</span>
                <span className="chip done">{t('resolved')} · {digest.resolved}</span>
              </div>
              <Link className="link" to={mapUrl}><Map size={16}/>{t('viewMap')}</Link>
            </div>
            {!digest.recent.length && <p className="muted">{t('noPublic')}</p>}
            {digest.recent.map(report => <Link key={report.complaintId} className="area-report" to={'/track/' + encodeURIComponent(report.complaintId)}>
              <div>
                <small>{report.complaintId} · {new Date(report.updatedAt).toLocaleDateString(lang + '-IN')}{report.isDemoData && ' · ' + t('demoRecord')}</small>
                <h3>{report.title}</h3>
              </div>
              <ReportStatus report={report}/>
            </Link>)}
            {digest.changed > 0 && <button className="link" onClick={markSeen}><CheckCheck size={17}/>{t('markSeen')}</button>}
          </>}
      </div>}
  </section>;
}

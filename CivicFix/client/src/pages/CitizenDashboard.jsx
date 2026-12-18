import ProtectedImage from '../components/ProtectedImage';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, LocateFixed, Map, Users, Search, ArrowRight, ClipboardList, MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import { Coordinates } from '../components/LiveLocationGate';

const actions = [
  [Camera,'quickReport','/report'], [LocateFixed,'quickLocateGps','/map?nearby=1'],
  [Map,'quickLiveMap','/map'], [Search,'quickTrackBtn','/track'], [Users,'quickCommunity','/community']
];
export function TrackSearch({ initial = '' }) {
  const [id,setId] = useState(initial);
  const navigate = useNavigate();
  const { t } = useLanguage();
  return <form className="flex gap-2 flex-wrap items-center" onSubmit={e => {
    e.preventDefault();
    if (id.trim()) navigate('/track/' + encodeURIComponent(id.trim().toUpperCase()));
  }}>
    <input className="control flex-1" style={{minWidth:140}} type="search" aria-label={t('trackId')} placeholder={t('trackHint')} maxLength={100}
      required pattern=".*\S.*" value={id} onChange={e => setId(e.target.value)}/>
    <button type="submit" className="secondary"><Search size={18}/>{t('search')}</button>
  </form>;
}

export default function CitizenDashboard() {
  const { user, revision } = useAuth();
  const { t, lang } = useLanguage();
  const [reports, setReports] = useState([]);
  const [tab, setTab] = useState('all');
  const [state, setState] = useState('loading');
  function load() {
    api.get('/complaints/my').then(({data}) => { setReports(data.complaints); setState('ready'); }).catch(() => setState('error'));
  }
  useEffect(load,[revision]);
  const counts = { all: reports, active: [], resolved: [], ...(reports.some((c) => c.status === 'Rejected') ? { rejected: [] } : {}) };
  for (const c of reports) {
    if (['Citizen Verified', 'Resolved'].includes(c.status)) counts.resolved.push(c);
    else if (c.status === 'Rejected' && counts.rejected) counts.rejected.push(c);
    else counts.active.push(c);
  }
  return <div className="page">
    <div className="row">
      <div className="min-w-0"><h1 style={{overflowWrap:'anywhere'}}>{t('welcome')}, {user.name.split(' ')[0]}</h1>
        <div className="muted mt-1 flex items-center gap-1.5"><MapPin size={16}/>{user.city}</div></div>
      <TrackSearch />
    </div>
    <section><h2 className="mb-3">{t('quickActions')}</h2>
      <div className="quick-grid">{actions.map(([Icon,key,path]) => <Link to={path} key={key}><span><Icon size={21}/></span>{t(key)}</Link>)}</div>
    </section>
    <section className="panel stack">
      <div className="row"><h2>{t('myReports')}</h2>
        <div className="tabs">{Object.entries(counts).map(([key,list])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{t(key)} · {list.length}</button>)}</div>
      </div>
      {state === 'loading' ? <div className="skeleton h-28"/> : state === 'error' ? <button onClick={load} className="secondary">{t('retry')}</button> :
        !counts[tab].length ? <div className="flex flex-col items-center text-center gap-3 py-9">
          <span className="badge-icon"><ClipboardList size={30}/></span>
          <h3>{t(reports.length ? 'noMatches' : 'noReports')}</h3>
          <p className="muted">{t('reportPrompt')}</p><Link className="link" to="/report">{t('quickReport')}<ArrowRight size={17}/></Link>
        </div> : counts[tab].map(c => {
          const [lng,lat] = c.location.coordinates;
          const review = c.validationResult?.status;
          return <Link className="report-link" key={c._id} to={'/track/' + c.complaintId}>
            {c.images?.[0] && <ProtectedImage src={c.images[0].url} alt={t(c.category)}/>}
            <div className="flex-1 min-w-[145px]"><small>{c.complaintId} · {new Date(c.createdAt).toLocaleDateString(lang+'-IN')}</small>
              <h3 className="mb-1">{c.title}</h3><Coordinates position={{lat,lng}}/></div>
            <span className={'chip ' + (c.status === 'Under Review' ? 'pending' : c.status === 'Rejected' ? 'bad' : '')}>{t(review === 'MORE_INFO_REQUESTED' ? 'attention' : c.status === 'Rejected' || review === 'REJECTED' ? 'rejected' : c.status)}</span>
            <ArrowRight size={19}/>
          </Link>;
        })}
    </section>
  </div>;
}

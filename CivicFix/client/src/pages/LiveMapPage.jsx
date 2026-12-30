import React, { useState, useEffect, useRef } from 'react';
import { Layers, Flame, LocateFixed, Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ReportStatus } from '../components/ComplaintTools';
import ComplaintMap from '../components/ComplaintMap';
import { Coordinates, getLiveFix } from '../components/LiveLocationGate';
import labels from '../context/labels.json';

const cities = { Vijayawada:[16.5062,80.648], Guntur:[16.3067,80.4365], Ongole:[15.5057,80.0499], Tirupati:[13.6288,79.4192], Visakhapatnam:[17.734,83.318] };
const statuses = ['Submitted','Under Review','Approved','Assigned','In Progress','Pending Verification','Resolved','Citizen Verified','Reopened'];
export default function LiveMapPage() {
  const { t } = useLanguage();
  const { revision } = useAuth();
  const [params,setParams] = useSearchParams();
  const near = params.get('nearby') === '1';
  const started = useRef(false);
  const [position,setPosition] = useState(null);
  const [city,setCity] = useState('all');
  const [category,setCategory] = useState('all');
  const [status,setStatus] = useState('all');
  const [query,setQuery] = useState('');
  const [search,setSearch] = useState('');
  const [clusters,setClusters] = useState(true);
  const [heat,setHeat] = useState(false);
  const [reports,setReports] = useState([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [refresh,setRefresh] = useState(0);
  async function locate() {
    setBusy(true); setError('');
    try {
      const fix = await getLiveFix({ force: true });
      setPosition(fix);
      setCity('all');
      setParams({nearby:'1'},{replace:true});
    } catch (err) { setError(err.message); setPosition(null); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (near && !started.current) { started.current = true; locate(); }
    if (!near) { started.current = false; setPosition(null); }
  }, [near]);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    const nearby = near && position;
    const url = nearby ? '/complaints/nearby' : '/complaints/public';
    api.get(url, { signal: abort.signal, params: nearby ? { lat:position.lat, lng:position.lng, radiusMeters:15000 } : { city, category, status, search, limit:150 } })
      .then(({data}) => { setReports(data.complaints); setError(e => e === 'unavailable' ? '' : e); })
      .catch(err => { if (!abort.signal.aborted) setError('unavailable'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [city,category,status,search,near,position,refresh,revision]);
  const list = reports.filter(c => (category === 'all' || category === c.category) && (status === 'all' || status === c.status) &&
    (!search || [c.title,c.description,c.complaintId,c.address,c.city,c.wardName].join(' ').toLowerCase().includes(search.toLowerCase())));
  const center = position ? [position.lat,position.lng] : cities[city] || (list.length ? [...list[0].location.coordinates].reverse() : [16.3,80.75]);
  const select = (label, options, value, onChange) => <select className="control" aria-label={t(label)} value={value} onChange={e => onChange(e.target.value)}>
    <option value="all">{t(label)}</option>{options.map(o=><option key={o} value={o}>{t(o)}</option>)}</select>;
  function clearFilters() {
    setParams({}); setPosition(null); setError(''); setCity('all'); setCategory('all'); setStatus('all'); setSearch(''); setQuery('');
  }
  return <div className="page live-map">
    <div className="row"><div><h1>{t('quickLiveMap')}</h1><p className="muted">{t('mapInfo')}</p></div>
      <button className="primary" disabled={busy} onClick={() => {started.current=true; locate();}}><LocateFixed size={17}/>{t(busy?'locating':'quickLocateGps')}</button>
    </div>
    <section className="panel stack">
      <form className="grid gap-3 md:grid-cols-3" onSubmit={e=>{e.preventDefault();setSearch(query.trim());setRefresh(n=>n+1);}}>
        <div className="md:col-span-3 flex gap-2">
          <input className="control" type="search" aria-label={t('search')} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('mapSearch')}/>
          <button className="secondary" type="submit"><Search size={17}/>{t('search')}</button></div>
        {select('cities',Object.keys(cities),city,c=>{setPosition(null);setParams({});setCity(c);})}
        {select('categories',Object.keys(labels.categories.hi),category,setCategory)}
        {select('statuses',statuses,status,setStatus)}
      </form>
      <div className="row">
        <div className="tabs"><button aria-pressed={clusters} onClick={()=>setClusters(v=>!v)}><Layers className="inline" size={16}/> {t('clusters')}</button>
          <button aria-pressed={heat} onClick={()=>setHeat(v=>!v)}><Flame className="inline" size={16}/> {t('heatmap')}</button>
          {(near || search || city !== 'all' || status !== 'all' || category !== 'all') && <button onClick={clearFilters}>{t('clearFilters')}</button>}</div>
        {position ? <Coordinates position={position}/> : <span className="text-xs muted">{t('mapCenter')} · {center[0].toFixed(5)}, {center[1].toFixed(5)}</span>}
      </div>
      {error && <div role="alert" className="notice error">{t(error)}</div>}
      <ComplaintMap center={center} zoom={position?16:cities[city] || list.length===1 ? 14 : 7} selectedPosition={position} accuracyRadiusMeters={position?.accuracyMeters}
        complaints={list} showClusters={clusters} showHeatmap={heat} heightClass="h-[420px]"/>
      {loading ? <p className="muted">{t('pleaseWait')}</p> : !list.length && <p className="muted">{t('noPublic')}</p>}
    </section>
    {!loading && list.length > 0 && <h2 aria-live="polite">{t('mapResults')} ({list.length})</h2>}
    <div className="grid md:grid-cols-2 gap-3">{list.map(c=>{
      const [lng,lat]=c.location.coordinates;
      return <Link to={'/track/'+c.complaintId} className="panel stack" key={c._id}>
        <div className="row"><strong>{c.complaintId}</strong><ReportStatus report={c}/></div>
        <h3>{c.title}</h3><Coordinates position={{lat,lng}}/>
      </Link>;
    })}</div>
  </div>;
}

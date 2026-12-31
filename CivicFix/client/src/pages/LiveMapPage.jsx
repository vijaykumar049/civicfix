import React, { useEffect, useRef, useState } from 'react';
import { Layers, Flame, LocateFixed, Search, MapPin, Scan, ArrowRight, X, Navigation } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ReportStatus } from '../components/ComplaintTools';
import ComplaintMap from '../components/ComplaintMap';
import { getLiveFix } from '../components/LiveLocationGate';
import { complaintCoordinates } from '../utils/mapMarkers';
import useAreas from '../hooks/useAreas';
import labels from '../context/labels.json';

const cities = { Vijayawada:[16.5062,80.648], Guntur:[16.3067,80.4365], Ongole:[15.5057,80.0499], Tirupati:[13.6288,79.4192], Visakhapatnam:[17.734,83.318] };
const statuses = ['Submitted','Under Review','Approved','Verified','Assigned','In Progress','Pending Verification','Resolved','Citizen Verified','Reopened'];
const ranges = [500, 1000, 3000, 5000, 15000];

// Use the public, privacy-adjusted point for both ordering and display.
function distanceTo(origin, report) {
  const point = complaintCoordinates(report);
  if (!point) return Infinity;
  const rad = Math.PI / 180;
  const a = Math.sin((point.lat - origin.lat) * rad / 2) ** 2 +
    Math.cos(origin.lat * rad) * Math.cos(point.lat * rad) * Math.sin((point.lng - origin.lng) * rad / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
}
function distanceLabel(metres) {
  if (!Number.isFinite(metres)) return '—';
  if (metres < 100) return '< 100 m';
  return metres < 1000 ? Math.round(metres / 10) * 10 + ' m' : Number((metres / 1000).toFixed(1)) + ' km';
}

export default function LiveMapPage() {
  const { t } = useLanguage();
  const { revision } = useAuth();
  const { areas } = useAreas();
  const [params, setParams] = useSearchParams();
  const near = params.get('nearby') === '1';
  const city = near ? '' : (params.get('city') || '').slice(0,120);
  const ward = city ? (params.get('ward') || '').slice(0,160) : '';
  const cityOptions = [...new Set([...Object.keys(cities), ...(areas || []).map(area => area.city), city].filter(Boolean))].sort();
  const wardOptions = [...new Set([...(areas?.find(a => a.city === city)?.wards || []), ward].filter(Boolean))];
  const [position, setPosition] = useState(null);
  const [radius, setRadius] = useState(3000);
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [clusters, setClusters] = useState(true);
  const [heat, setHeat] = useState(false);
  const [reports, setReports] = useState([]);
  const [target, setTarget] = useState(null);
  const [geoError, setGeoError] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [fixAttempt, setFixAttempt] = useState(0);
  const mapSection = useRef(null);
  const nearby = near && position;
  const locating = near && !position && !geoError;

  useEffect(() => {
    let current = true;
    setGeoError('');
    setPosition(null);
    if (near) {
      getLiveFix({force:true}).then(fix => { if (current) setPosition(fix); })
        .catch(err => { if (current) setGeoError(err.message); });
    }
    return () => { current = false; };
  }, [near, fixAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    setTarget(null);
    setError(false);
    setLoading(true);
    if (locating) { setReports([]); return; }
    const filters = { category, status, search };
    const request = nearby
      ? { lat:position.lat, lng:position.lng, radiusMeters:radius, ...filters }
      : { city, ward, limit:150, ...filters };
    api.get(nearby ? '/complaints/nearby' : '/complaints/public', { signal:controller.signal, params:request })
      .then(({data}) => {
        const items = data.complaints.filter(c => complaintCoordinates(c));
        if (nearby) {
          for (const item of items) item.distance = distanceTo(position, item);
          items.sort((a,b) => a.distance - b.distance);
        }
        setReports(items);
      })
      .catch(() => { if (!controller.signal.aborted) { setReports([]); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [city, ward, category, status, search, near, nearby, position, locating, radius, refresh, revision]);

  function clearFilters() {
    setParams({});
    setCategory(''); setStatus(''); setSearch(''); setQuery('');
    setRadius(3000); setTarget(null); setGeoError('');
  }
  function focus(report) {
    setTarget(report);
    mapSection.current?.scrollIntoView({ block:'start', behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const center = target ? [...target.location.coordinates].reverse()
    : nearby ? [position.lat,position.lng] : (!ward && cities[city]) ||
      (reports.length ? [...reports[0].location.coordinates].reverse() : cities.Vijayawada);
  const zoom = target ? 17 : nearby ? ({500:15,1000:14,3000:13,5000:12,15000:10})[radius]
    : ward || reports.length === 1 ? 14 : city ? 12 : 7;
  function select(label, options, value, change, translate = true) {
    return <select className="control" aria-label={t(label)} value={value} onChange={e => change(e.target.value)}>
      <option value="">{t(label)}</option>
      {options.map(o => <option key={o} value={o}>{translate ? t(o) : o}</option>)}
    </select>;
  }

  return <div className="page live-map">
    <div className="row page-intro">
      <div><h1>{t('quickLiveMap')}</h1><p className="muted">{t(nearby ? 'mapInfo' : 'locateTip')}</p></div>
      <button className="primary" disabled={locating} onClick={() => {
        if (near) setFixAttempt(n => n + 1);
        else setParams({nearby:'1'});
      }}><LocateFixed size={17}/>{t(locating ? 'locating' : nearby ? 'refresh' : 'quickLocateGps')}</button>
    </div>
    <section className="panel stack map-panel">
      <form className="map-filters" onSubmit={e => {e.preventDefault(); setSearch(query.trim()); setRefresh(n => n + 1);}}>
        <div className="flex gap-2">
          <label className="search-box flex-1"><Search size={17}/><input type="search" aria-label={t('search')} maxLength={120}
            value={query} onChange={e => { setQuery(e.target.value); if (!e.target.value) setSearch(''); }} placeholder={t('mapSearch')}/></label>
          <button className="secondary" type="submit">{t('search')}</button>
        </div>
        <div className="map-selectors">
          {select('cities',cityOptions,city,value => setParams(value ? { city:value } : {}),false)}
          {city && !!wardOptions.length && select('allWards',wardOptions,ward,value => setParams(value ? {city,ward:value} : {city}),false)}
          {select('categories',Object.keys(labels.categories.hi),category,setCategory)}
          {select('statuses',statuses,status,setStatus)}
        </div>
      </form>
      {nearby && <div className="nearby-range">
        <div className="row">
          <strong className="flex items-center gap-2"><Scan size={18}/>{t('nearRange')}</strong>
          <div role="group" aria-label={t('nearRange')}>{ranges.map(m => <button key={m} aria-pressed={radius === m}
            onClick={() => setRadius(m)}>{distanceLabel(m)}</button>)}</div>
        </div>
        <small>{t('rangeHint')}</small>
      </div>}
      <div className="row">
        <div className="tabs">
          <button aria-pressed={clusters} onClick={() => setClusters(v=>!v)}><Layers className="inline" size={16}/> {t('clusters')}</button>
          <button aria-pressed={heat} onClick={() => setHeat(v=>!v)}><Flame className="inline" size={16}/> {t('heatmap')}</button>
        </div>
        {(near || search || city || status || category) && <button className="link" onClick={clearFilters}><X size={16}/>{t('clearFilters')}</button>}
      </div>
      {geoError && <div role="alert" className="notice error">{t(geoError)}</div>}
      {error && <div role="alert" className="notice error row">{t('unavailable')}<button onClick={() => setRefresh(n => n + 1)}>{t('retry')}</button></div>}
      <div className="map-explorer">
      <div className="map-canvas" ref={mapSection}>
        {target && <div className="focus-card">
          <Link to={'/track/' + target.complaintId}><MapPin size={17}/><span>{target.title}</span><ArrowRight size={16}/></Link>
          <button className="icon-btn" onClick={() => setTarget(null)} aria-label={t('close')}><X size={17}/></button>
        </div>}
        <ComplaintMap center={center} zoom={zoom} selectedPosition={nearby || null} accuracyRadiusMeters={position?.accuracyMeters}
          searchRadiusMeters={nearby ? radius : null} complaints={reports} showClusters={clusters} showHeatmap={heat} heightClass="map-height"/>
      </div>
      <section className="map-sidebar" aria-label={t('mapResults')}>
      <h2 aria-live="polite">{t(nearby ? 'nearestIssues' : 'mapResults')} {!loading && <span>{reports.length}</span>}</h2>
      {loading ? <p className="muted" role="status">{t(locating ? 'locating' : 'pleaseWait')}</p> : !reports.length && !error && <p className="muted">{t('noPublic')}</p>}
      {!loading && reports.length > 0 &&
      <div className="map-results">{reports.map(c => <article className="panel" key={c._id} data-focused={target?.complaintId === c.complaintId}>
        <div className="row"><strong>{c.complaintId}</strong><ReportStatus report={c}/></div>
        <h3><Link to={'/track/' + c.complaintId}>{c.title}</Link></h3>
        <small className="flex gap-1.5 items-center"><MapPin size={14}/>{[c.wardName,c.city].filter(Boolean).join(', ')}
          {c.isDemoData && ' · ' + t('demoRecord')}</small>
        {c.isResidentialPrivacyProtected && <small>{t('approxLocation')}</small>}
        <div className="row">
          {nearby && <span title={t('approxDistance')} className="distance"><Navigation size={14}/>{distanceLabel(c.distance)}</span>}
          <button className="link" onClick={() => focus(c)}><Scan size={15}/>{t('mapFocus')}</button>
          <Link className="link" to={'/track/' + c.complaintId}>{t('navTrack')}<ArrowRight size={16}/></Link>
        </div>
      </article>)}</div>}
      </section>
      </div>
    </section>
  </div>;
}

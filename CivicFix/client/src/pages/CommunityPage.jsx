import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, MapPin, ArrowUpRight, Map as MapIcon, LayoutGrid, List, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { CategorySymbol, ReportFilters, ReportStatus, filterReports } from '../components/ComplaintTools';
import ProtectedImage from '../components/ProtectedImage';
import api from '../services/api';

export default function CommunityPage() {
  const { user, revision, addToast } = useAuth();
  const { t, lang } = useLanguage();
  const [items, setItems] = useState(null);
  const [city, setCity] = useState('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('popular');
  const [view, setView] = useState('cards');
  const [group, setGroup] = useState('all');
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get('/community/feed', { signal: controller.signal })
      .then(({data}) => { setItems(data.complaints); setFailed(false); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [revision, refresh]);
  const cities = [...new Set(items?.map(c => c.city).filter(Boolean))].sort();
  const matches = items && filterReports(items.filter(c => city === 'all' || c.city === city), query, order, t);
  const isResolved = c => ['Resolved', 'Citizen Verified'].includes(c.status);
  const list = matches?.filter(c => group === 'all' || (group === 'resolved') === isResolved(c));
  function reset() { setCity('all'); setQuery(''); setGroup('all'); }
  async function vote(c, voteType) {
    setBusy(c._id);
    try {
      await api.post('/community/complaints/' + c._id + '/vote', {voteType});
      setRefresh(n => n + 1);
    } catch (err) { addToast(t(err.response?.status === 409 ? 'supported' : 'unavailable'), 'error'); }
    finally { setBusy(''); }
  }
  return <div className="page community">
    <div className="row page-intro">
      <div><h1>{t('navCommunity')}</h1><p className="muted mt-1">{t('communityInfo')}</p></div>
      <Link className="secondary" to="/map"><MapIcon size={18}/>{t('quickLiveMap')}</Link>
    </div>
    <div className="feed-toolbar">
    <ReportFilters popular {...{query, setQuery, order, setOrder}}>
      <select aria-label={t('cities')} className="control" value={city} onChange={e => setCity(e.target.value)}>
        <option value="all">{t('cities')}</option>{cities.map(c => <option key={c}>{c}</option>)}
      </select>
    </ReportFilters>
    <div className="row feed-switches">
      <div className="tabs" role="group" aria-label={t('statuses')}>
        {['all','active','resolved'].map(value => <button key={value} onClick={() => setGroup(value)} aria-pressed={value === group}>
          {t(value)}{matches && <span>{value === 'all' ? matches.length : matches.filter(c => isResolved(c) === (value === 'resolved')).length}</span>}
        </button>)}
      </div>
      <div className="view-switch" role="group" aria-label={t('reportView')}>
        {[[LayoutGrid,'cards'],[List,'list']].map(([Icon,key]) => <button key={key} aria-label={t(key + 'View')}
          title={t(key + 'View')} aria-pressed={view === key} onClick={() => setView(key)}><Icon size={17}/></button>)}
      </div>
    </div>
    </div>
    {failed ? <div role="alert" className="notice error row">{t('unavailable')}
      <button className="secondary" onClick={() => { setFailed(false); setRefresh(n => n + 1); }}>{t('retry')}</button></div>
      : !list ? <div className="skeleton h-36"/> : !list.length ? <div className="panel empty-reports" role="status">
        {t(items.length ? 'noMatches' : 'noPublic')}
        {(city !== 'all' || query || group !== 'all') && <button className="link" onClick={reset}>{t('clearFilters')}</button>}
      </div> : <div className={'grid-two feed-' + view}>{list.map(c => <article className="panel stack" key={c._id}>
        <div className="row feed-id">
          <div className="feed-category"><CategorySymbol category={c.category}/>
            <div><strong>{t(c.category)}</strong><Link className="link" to={'/track/' + c.complaintId}>{c.complaintId}<ArrowUpRight size={13}/></Link></div>
          </div>
          <ReportStatus report={c}/></div>
        {view === 'cards' && c.images?.[0] && <ProtectedImage className="rounded-xl max-h-56 object-cover" alt={t(c.category)}
          src={c.images[0].url} fallback={<></>}/>}
        <div><small className="flex items-center gap-1.5"><MapPin size={14}/>{[c.wardName,c.city].filter(Boolean).join(', ')}</small>
          <h2 className="mt-2"><Link to={'/track/' + c.complaintId}>{c.title}</Link></h2></div>
        {view === 'cards' && <p className="muted feed-excerpt">{c.description}</p>}
        <small className="mt-auto">{new Date(c.createdAt).toLocaleDateString(lang + '-IN', {day:'numeric',month:'short',year:'numeric'})}
          {c.isDemoData && ' · ' + t('demoRecord')}</small>
        {user.role === 'citizen' && <div className="row vote-actions">
          <button disabled={!!busy || c.userSupported} onClick={() => vote(c,'support')} className="secondary" data-selected={!!c.userSupported}>{c.userSupported ? <Check size={16}/> : <ThumbsUp size={16}/>}{t(c.userSupported ? 'supported' : 'support')} · {c.supportCount}</button>
          <button disabled={!!busy || c.userConfirmedExists} onClick={() => vote(c,'still_exists')} className="secondary" data-selected={!!c.userConfirmedExists}><MapPin size={16}/>{t('stillExists')} · {c.stillExistsConfirmations}</button>
        </div>}
      </article>)}</div>}
  </div>;
}

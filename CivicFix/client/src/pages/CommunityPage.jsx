import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, MapPin, ArrowUpRight, Map as MapIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ReportFilters, ReportStatus, filterReports } from '../components/ComplaintTools';
import ProtectedImage from '../components/ProtectedImage';
import api from '../services/api';

export default function CommunityPage() {
  const { user, revision, addToast } = useAuth();
  const { t, lang } = useLanguage();
  const [items, setItems] = useState(null);
  const [city, setCity] = useState('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('popular');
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
  const list = items && filterReports(items.filter(c => city === 'all' || c.city === city), query, order, t);
  async function vote(c, voteType) {
    setBusy(c._id);
    try {
      await api.post('/community/complaints/' + c._id + '/vote', {voteType});
      setRefresh(n => n + 1);
    } catch (err) { addToast(t(err.response?.status === 409 ? 'supported' : 'unavailable'), 'error'); }
    finally { setBusy(''); }
  }
  return <div className="page community">
    <div className="row">
      <div><h1>{t('navCommunity')}</h1><p className="muted mt-1">{t('communityInfo')}</p></div>
      <Link className="secondary" to="/map"><MapIcon size={18}/>{t('quickLiveMap')}</Link>
    </div>
    <ReportFilters popular {...{query, setQuery, order, setOrder}}>
      <select aria-label={t('cities')} className="control" value={city} onChange={e => setCity(e.target.value)}>
        <option value="all">{t('cities')}</option>{cities.map(c => <option key={c}>{c}</option>)}
      </select>
    </ReportFilters>
    {failed ? <div role="alert" className="notice error row">{t('unavailable')}
      <button className="secondary" onClick={() => { setFailed(false); setRefresh(n => n + 1); }}>{t('retry')}</button></div>
      : !list ? <div className="skeleton h-36"/> : !list.length ? <div className="panel empty-reports" role="status">
        {t(items.length ? 'noMatches' : 'noPublic')}
        {(city !== 'all' || query) && <button className="link" onClick={() => { setCity('all'); setQuery(''); }}>{t('clearFilters')}</button>}
      </div> : <div className="grid-two">{list.map(c => <article className="panel stack" key={c._id}>
        <div className="row"><Link className="link" to={'/track/' + c.complaintId}>{c.complaintId}<ArrowUpRight size={16}/></Link>
          <ReportStatus report={c}/></div>
        {c.images?.[0] && <ProtectedImage className="rounded-xl max-h-56 object-cover" alt={t(c.category)}
          src={c.images[0].url} fallback={<></>}/>}
        <div><small className="flex items-center gap-1.5"><MapPin size={14}/>{[c.wardName,c.city].filter(Boolean).join(', ')}</small>
          <h2 className="mt-2"><Link to={'/track/' + c.complaintId}>{c.title}</Link></h2></div>
        <p className="muted">{c.description}</p>
        <small className="mt-auto">{t(c.category)} · {new Date(c.createdAt).toLocaleDateString(lang + '-IN')}
          {c.isDemoData && ' · ' + t('demoRecord')}</small>
        {user.role === 'citizen' && <div className="row vote-actions">
          <button disabled={!!busy || c.userSupported} onClick={() => vote(c,'support')} className="secondary"><ThumbsUp size={16}/>{t(c.userSupported ? 'supported' : 'support')} · {c.supportCount}</button>
          <button disabled={!!busy || c.userConfirmedExists} onClick={() => vote(c,'still_exists')} className="secondary"><MapPin size={16}/>{t('stillExists')} · {c.stillExistsConfirmations}</button>
        </div>}
      </article>)}</div>}
  </div>;
}

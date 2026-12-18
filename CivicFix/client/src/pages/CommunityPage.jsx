import ProtectedImage from '../components/ProtectedImage';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

export default function CommunityPage() {
  const { user, revision, addToast } = useAuth();
  const { t } = useLanguage();
  const [items,setItems] = useState(null);
  const [city,setCity] = useState('all');
  const [busy,setBusy] = useState('');
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    let active = true;
    api.get('/community/feed').then(res=>{if(active)setItems(res.data.complaints);}).catch(()=>{if(active){setItems([]);addToast(t('unavailable'),'error');}});
    return ()=>{ active = false; };
  },[revision,refresh]);
  const list = items?.filter(c => city === 'all' || c.city === city);
  async function vote(c,voteType) {
    setBusy(c._id);
    try { await api.post('/community/complaints/'+c._id+'/vote',{voteType}); setRefresh(n=>n+1); }
    catch(err){addToast(t(err.response?.status===409?'supported':'unavailable'),'error');}
    finally { setBusy(''); }
  }
  return <div className="page"><div className="row">
    <div><h1>{t('navCommunity')}</h1><p className="muted mt-1">{t('communityInfo')}</p></div>
    <select aria-label={t('cities')} style={{width:'auto'}} className="control" value={city} onChange={e=>setCity(e.target.value)}>
      <option value="all">{t('cities')}</option>{[...new Set(items?.map(c=>c.city))].map(c=><option key={c}>{c}</option>)}</select>
    </div>
    {!list ? <div className="skeleton h-36"/> : !list.length ? <div className="panel">{t('noPublic')}</div> :
    <div className="grid-two">{list.map(c=><article className="panel stack" key={c._id}>
      <div className="row"><Link className="link" to={'/track/'+c.complaintId}>{c.complaintId}</Link><span className="chip">{t(c.status)}</span></div>
      {c.images?.[0] && <ProtectedImage className="rounded-lg max-h-56 object-cover" alt={t(c.category)} src={c.images[0].url}/>}
      <h2>{c.title}</h2><p className="muted">{c.description}</p><small>{t(c.category)} · {c.wardName}, {c.city}</small>
      {user.role==='citizen' && <div className="row">
        <button disabled={!!busy || c.userSupported} onClick={()=>vote(c,'support')} className="secondary"><ThumbsUp size={16}/>{t(c.userSupported?'supported':'support')} · {c.supportCount}</button>
        <button disabled={!!busy || c.userConfirmedExists} onClick={()=>vote(c,'still_exists')} className="secondary"><MapPin size={16}/>{t('stillExists')} · {c.stillExistsConfirmations}</button>
      </div>}
    </article>)}</div>}
  </div>;
}

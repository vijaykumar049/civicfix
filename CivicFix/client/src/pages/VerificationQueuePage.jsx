import ProtectedImage from '../components/ProtectedImage';
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RotateCw, ClipboardCheck, Check, MessageCircle, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import ValidationResultBanner from '../components/ValidationResultBanner';
import { Coordinates } from '../components/LiveLocationGate';
import ComplaintMap from '../components/ComplaintMap';

export default function VerificationQueuePage() {
  const { t } = useLanguage();
  const { addToast, revision } = useAuth();
  const [params] = useSearchParams();
  const [filter,setFilter] = useState(params.has('report') ? 'all' : 'pending');
  const [items,setItems] = useState(null);
  const [selected,setSelected] = useState(params.get('report'));
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [error,setError] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('/admin/verification-queue', {params:{filter},signal:controller.signal}).then(({data})=>{
      setItems(data.queue);
      setSelected(old=>data.queue.some(c=>c._id===old) ? old : data.queue[0]?._id);
      setError(false);
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[filter,refresh,revision]);
  useEffect(()=>setNote(''),[selected]);
  const c = items?.find(r=>r._id===selected);
  const image = c?.images?.[0];
  const [lng,lat] = c?.location?.coordinates || [];
  async function decide(action) {
    if (!c || busy) return;
    setBusy(true);
    try {
      await api.patch('/admin/complaints/'+c._id+'/verification-decision',{action,note});
      addToast(t('saved'),'success');
      setNote('');setRefresh(v=>v+1);
    } catch {addToast(t('unavailable'),'error');}
    finally {setBusy(false);}
  }
  return <div className="page verification-queue">
    <div className="row page-intro"><div><h1>{t('portalVerification')}</h1><p className="muted">{t('limitations')}</p></div>
      <button onClick={()=>setRefresh(v=>v+1)} className="secondary"><RotateCw size={16}/>{t('refresh')}</button></div>
    <div className="tabs">{['pending','appeals','more_info','approved','rejected','all'].map(key=>
      <button key={key} disabled={busy} aria-pressed={filter===key} onClick={()=>{ if(key!==filter) {setItems(null);setFilter(key);} }}>{t(key)}</button>)}</div>
    {error && <div className="notice error">{t('unavailable')}</div>}
    {error ? null : !items ? <div className="skeleton h-36"/> : !items.length ? <div className="panel empty-reports">
      <span className="badge-icon"><ClipboardCheck size={30}/></span>
      <h2>{t('noReview')}</h2><p className="muted">{t('reviewGuidance')}</p>
      {filter !== 'all' && <button className="secondary" onClick={() => {setItems(null);setFilter('all');}}>{t('seeAllReports')}</button>}
    </div> :
      <div className="grid lg:grid-cols-5 gap-5 items-start">
        <div className="stack lg:col-span-2 max-h-[320px] lg:max-h-[78vh] overflow-auto">
          {items.map(r=><button key={r._id} disabled={busy} onClick={()=>setSelected(r._id)} className="panel stack text-left" style={{borderColor:r._id===selected?'var(--primary)':undefined,gap:7}}>
            <div className="row w-full"><strong>{r.complaintId}</strong><span className="chip">{r.validationResult?.trustScore}/100</span></div>
            <h3 className="break-words">{r.title}</h3><small>{t(r.category)} · {r.city}</small>
            <p className="text-xs">{t(r.validationResult?.status)}</p>
          </button>)}
        </div>
        {c && <section className="panel stack lg:col-span-3">
          <div className="row"><strong>{c.complaintId}</strong><Link className="link" to={'/track/'+c.complaintId}>{t('viewTimeline')}</Link></div>
          <h2 className="break-words">{c.title}</h2><p className="break-words">{c.description}</p>
          <small>{t(c.category)} · {c.citizenId?.name} · {new Date(c.createdAt).toLocaleString()}</small>
          {image && <><ProtectedImage src={image.url} alt={t(c.category)} className="rounded-xl max-h-[380px] object-contain bg-slate-950"/>
            <Coordinates position={image.geoTag}/></>}
          <p>{c.address}</p>
          <Coordinates position={c.submissionMetadata?.submitLocation}/>
          <ComplaintMap center={[lat,lng]} selectedPosition={{lat,lng}} accuracyRadiusMeters={c.submissionMetadata?.submitLocation?.accuracyMeters} zoom={16} heightClass="h-[220px]"/>
          <ValidationResultBanner validationResult={c.validationResult} complaintId={c._id}/>
          <label className="field">{t('reviewNote')}<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
          <div className="flex flex-wrap gap-2">
            <button className="primary" disabled={busy} onClick={()=>decide('approve')}><Check size={16}/>{t('approve')}</button>
            <button className="secondary" disabled={busy} onClick={()=>decide('request_more_info')}><MessageCircle size={16}/>{t('more_info')}</button>
            <button className="secondary text-rose-600" disabled={busy} onClick={()=>decide('reject')}><X size={16}/>{t('reject')}</button>
          </div>
        </section>}
      </div>}
  </div>;
}

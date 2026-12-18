import ProtectedImage from '../components/ProtectedImage';
import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, RotateCcw, Circle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { TrackSearch } from './CitizenDashboard';
import { Coordinates } from '../components/LiveLocationGate';
import ComplaintMap from '../components/ComplaintMap';
import BeforeAfterSlider from '../components/BeforeAfterSlider';
import ValidationResultBanner from '../components/ValidationResultBanner';
import api from '../services/api';

export default function TrackComplaintPage() {
  const { id } = useParams();
  const { lang, t } = useLanguage();
  const { user, addToast, revision } = useAuth();
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [rating,setRating] = useState(5);
  const [comment,setComment] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {setData(null);setError('');}, [id]);
  useEffect(() => {
    if (!id) return;
    const abort = new AbortController();
    api.get('/complaints/track/' + encodeURIComponent(id), { params:{ lang }, signal:abort.signal })
      .then(res=>{setData(res.data);setError('');}).catch(e=>{if (!abort.signal.aborted) setError(e.response?.status === 404 ? 'notFound' : 'unavailable');});
    return () => abort.abort();
  },[id,lang,refresh,revision]);
  const c = data?.complaint;
  const TRACK_STEPS = ['Submitted', 'Approved', 'Assigned', 'In Progress', 'Pending Verification', 'Resolved'];
  const effectiveStatus =
    c?.status === 'Citizen Verified'
      ? 'Resolved'
      : c?.status === 'Verified'
      ? 'Approved'
      : c?.status === 'Under Review'
      ? 'Submitted'
      : c?.status === 'Reopened'
      ? 'In Progress'
      : c?.status;
  const activeStepIdx = TRACK_STEPS.indexOf(effectiveStatus);
  const [lng,lat] = c?.location?.coordinates || [];
  const image = c?.images?.[0];
  const after = c?.resolutionImages?.at(-1);
  const location = {lat,lng,accuracyMeters:c?.submissionMetadata?.submitLocation?.accuracyMeters};
  async function verify(action) {
    setBusy(true);
    try {
      await api.post('/complaints/'+c._id+'/verify',{ action,rating,comment });
      setRefresh(n=>n+1); addToast(t('saved'),'success');
    } catch {addToast(t('unavailable'),'error');} finally {setBusy(false);}
  }
  return <div className="page">
    <div className="row"><h1>{t('quickTrackBtn')}</h1><TrackSearch key={id} initial={id}/></div>
    {error && <div className="notice error">{t(error)}</div>}
    {!id ? <section className="panel stack items-center text-center"><p>{t('trackHelp')}</p>
      {user.role === 'citizen' && <Link to="/dashboard" className="link">{t('myReports')}</Link>}</section>
    : !data && !error && <div className="skeleton h-52"/>}
    {c && <div className="grid-two">
      <div className="stack">
        <section className="panel stack">
          <div className="row"><strong>{c.complaintId}</strong><span className="chip">{t(c.status)}</span></div>
          <h2 className="break-words">{c.title}</h2>
          <p className="muted break-words">{c.description}</p>
          <div className="row"><span>{t(c.category)}</span><span>{t('priority')} · {t(c.priority)}</span></div>
          <p>{c.departmentId?.name} · {c.wardName}</p>
          {c.requiredWorkerType && (
            <p className="text-xs"><strong>{t('requiredWorkerType')}:</strong> {c.requiredWorkerType}</p>
          )}
          {c.assignedWorkerId?.name && (
            <p className="text-xs">
              <strong>{t('assignedWorker')}:</strong> {c.assignedWorkerId.name}
              {c.assignedWorkerId.phone ? ` (${c.assignedWorkerId.phone})` : ''}
            </p>
          )}
          {c.status === 'Rejected' && (c.officerVerification?.rejectionReason || c.validationResult?.reviewNote || c.validationResult?.reviewerNote) && (
            <div className="notice error">
              <strong>{t('Rejected')}:</strong>{' '}
              {c.officerVerification?.rejectionReason || c.validationResult?.reviewNote || c.validationResult?.reviewerNote}
            </div>
          )}
          {c.status === 'Reopened' && c.completionVerification?.status === 'Rework Requested' && c.completionVerification?.note && (
            <div className="notice error">
              <strong>Rework Ordered ({c.completionVerification.reworkCount || 1}):</strong>{' '}
              {c.completionVerification.note}
            </div>
          )}
          <div className="stack gap-2 pt-2">
            <strong className="text-xs uppercase tracking-wide muted">{t('complaintProgress')}</strong>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TRACK_STEPS.map((stepName, idx) => {
                const isRejected = c.status === 'Rejected';
                const reached = !isRejected && activeStepIdx >= idx;
                const isCurrent = !isRejected && activeStepIdx === idx;
                return (
                  <div
                    key={stepName}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      isCurrent
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : reached
                        ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-300/60 dark:border-slate-700/60 opacity-60'
                    }`}
                  >
                    {idx + 1}. {t(stepName)}
                  </div>
                );
              })}
            </div>
          </div>
          {c.resolutionDeadline && <small>{t('deadline')} · {new Date(c.resolutionDeadline).toLocaleString(lang+'-IN')}</small>}
          {c.voiceMetadata?.audioUrl && <audio src={c.voiceMetadata.audioUrl} controls className="w-full"/>}
          {c.resolutionNotes && <p>{c.resolutionNotes}</p>}
          <ValidationResultBanner key={c._id} complaintId={c._id} validationResult={c.validationResult} canAppeal={data.canVerify} onToast={addToast} onAppealed={()=>setRefresh(n=>n+1)} />
          {user.role === 'admin' && <Link className="primary" to={'/admin/verification-queue?report='+c._id}>{t('portalVerification')}</Link>}
        </section>
        <section className="panel stack"><h2>{t('history')}</h2>
          {c.statusHistory?.map((entry,i) => <div key={entry._id || i} className="flex gap-3">
            <Circle size={13} className="mt-1 text-emerald-600"/><div><strong>{t(entry.toStatus)}</strong>
            {entry.changedByName && <span className="muted text-xs"> · {entry.changedByName} ({entry.changedByRole})</span>}
            <div><small>{new Date(entry.createdAt).toLocaleString(lang+'-IN')}</small></div>
            {entry.note && <p className="muted text-xs">{entry.note}</p>}</div></div>)}
        </section>
        {data.canVerify && c.status === 'Resolved' && <section className="panel stack">
          <h2>{t('verifyRepair')}</h2>
          <select className="control" value={rating} onChange={e=>setRating(+e.target.value)}>{[5,4,3,2,1].map(n=><option value={n} key={n}>{'★'.repeat(n)}</option>)}</select>
          <textarea className="control" placeholder={t('feedback')} maxLength={350} value={comment} onChange={e=>setComment(e.target.value)}/>
          <div className="row"><button disabled={busy} onClick={()=>verify('verify')} className="primary"><CheckCircle2 size={18}/>{t('confirmRepair')}</button>
            <button disabled={busy} onClick={()=>verify('reopen')} className="secondary"><RotateCcw size={18}/>{t('reopen')}</button></div>
        </section>}
      </div>
      <section className="panel stack">
        {image && <><h2>{t('photo')}</h2>
          {after ? <BeforeAfterSlider beforeImage={image.url} afterImage={after.url}/> : <ProtectedImage className="w-full rounded-xl object-contain bg-slate-950 max-h-[360px]" src={image.url} alt={t(c.category)}/>}
          <Coordinates position={image.geoTag}/>{image.geoTag?.capturedAt && <small>{new Date(image.geoTag.capturedAt).toLocaleString(lang+'-IN')}</small>}</>}
        <h2>{t('reportLocation')}</h2><p>{c.address}</p>
        {c.submissionMetadata?.capturedPlace?.nearestLandmark && (
          <p className="text-xs"><strong>{t('nearestLandmark')}:</strong> {c.submissionMetadata.capturedPlace.nearestLandmark}</p>
        )}
        <p className="muted text-xs">
          {[
            (c.village || c.submissionMetadata?.capturedPlace?.village) ? `${t('village')}: ${c.village || c.submissionMetadata.capturedPlace.village}` : '',
            c.wardName ? `${t('ward')}: ${c.wardName}` : '',
            (c.mandal || c.submissionMetadata?.capturedPlace?.mandal) ? `${t('mandal')}: ${c.mandal || c.submissionMetadata.capturedPlace.mandal}` : '',
            c.city && c.city !== (c.village || c.submissionMetadata?.capturedPlace?.village) ? `${t('city')}: ${c.city}` : '',
            c.district ? `${t('district')}: ${c.district}` : '',
            (c.state || c.submissionMetadata?.capturedPlace?.state) ? `${t('state')}: ${c.state || c.submissionMetadata.capturedPlace.state}` : '',
          ].filter(Boolean).join(' · ')}
        </p>
        {c.submissionMetadata?.capturedPlace?.summary && c.submissionMetadata.capturedPlace.summary !== c.address && (
          <p className="muted text-xs">{c.submissionMetadata.capturedPlace.summary}</p>
        )}
        <Coordinates position={location}/>
        <ComplaintMap selectedPosition={location} center={[lat,lng]} zoom={16} accuracyRadiusMeters={location.accuracyMeters} heightClass="h-[270px]"/>
        <div className="row"><small>{c.complaintId}</small><QRCodeSVG value={window.location.origin+'/track/'+c.complaintId} size={86} marginSize={2}/></div>
      </section>
    </div>}
  </div>;
}

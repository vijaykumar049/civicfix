import ProtectedImage from '../components/ProtectedImage';
import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import TrackingReceipt from '../components/TrackingReceipt';
import { Check, CheckCircle2, RotateCcw, Circle, ScanLine, Search, ArrowRight, Clock3, History, MapPin, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ComplaintLink, ReportStatus, useMyComplaints } from '../components/ComplaintTools';
import { Coordinates } from '../components/LiveLocationGate';
import ComplaintMap from '../components/ComplaintMap';
import BeforeAfterSlider from '../components/BeforeAfterSlider';
import ValidationResultBanner from '../components/ValidationResultBanner';
import api from '../services/api';

function TrackSearch({ initial = '', retry }) {
  const [value, setValue] = useState(initial);
  const navigate = useNavigate();
  const { t } = useLanguage();
  function track(e) {
    e.preventDefault();
    const code = value.trim().toUpperCase();
    if (!code) return;
    if (code === initial) retry();
    else navigate('/track/' + encodeURIComponent(code));
  }
  return <form className="tracking-form" onSubmit={track}>
    <label className="search-box"><ScanLine size={20}/>
      <input type="search" aria-label={t('trackId')} placeholder={t('trackHint')} maxLength={100}
        required value={value} onChange={e => setValue(e.target.value)}/>
    </label>
    <button type="submit" className="primary" disabled={!value.trim()}><Search size={18}/>{t('search')}</button>
  </form>;
}

function RecentReports() {
  const { t } = useLanguage();
  const { reports, state, retry } = useMyComplaints();
  if (state === 'loading') return <div className="skeleton h-32"/>;
  if (state === 'error') return <button className="secondary" onClick={retry}>{t('retry')}</button>;
  return <section className="panel complaints-panel">
    <div className="row">
      <h2 className="flex items-center gap-2"><Clock3 size={19}/>{t('recentReports')}</h2>
      <Link className="link" to="/dashboard">{t('myReports')}<ArrowRight size={16}/></Link>
    </div>
    {reports.length ? reports.slice(0,4).map(report => <div className="complaint-row" key={report._id}>
      <ComplaintLink report={report}/>
    </div>) : <div className="empty-reports"><p>{t('noReports')}</p><Link className="link" to="/report">{t('quickReport')}</Link></div>}
  </section>;
}

export default function TrackComplaintPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const { lang, t } = useLanguage();
  const { user, addToast, revision } = useAuth();
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [rating,setRating] = useState(5);
  const [comment,setComment] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {setData(null);setError('');setRating(5);setComment('');}, [id]);
  useEffect(() => {
    if (!id) return;
    const abort = new AbortController();
    api.get('/complaints/track/' + encodeURIComponent(id), { params:{ lang }, signal:abort.signal })
      .then(res=>{setData(res.data);setError('');}).catch(e=>{if (!abort.signal.aborted) setError(e.response?.status === 404 ? 'notFound' : 'unavailable');});
    return () => abort.abort();
  },[id,lang,refresh,revision]);
  const c = data?.complaint;
  const canReview = data?.canVerify && c?.status === 'Resolved';
  useEffect(() => {
    if (!canReview || hash !== '#verify-repair') return;
    const review = document.getElementById('verify-repair');
    review?.focus({ preventScroll:true });
    review?.scrollIntoView({ block:'center' });
  }, [canReview, hash, id]);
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
  return <div className={'page ' + (id ? 'track-detail' : 'track-start')}>
    <div className={id ? 'row page-intro' : 'panel track-intro'}>
      {!id && <span className="badge-icon"><ScanLine size={29}/></span>}
      <div><h1>{t('quickTrackBtn')}</h1>{id && <p className="muted">{t('trackSubtitle')}</p>}</div>
      {!id && <p className="muted">{t('trackHelp')}</p>}
      <TrackSearch key={id} initial={id} retry={() => { setError(''); setRefresh(n=>n+1); }}/>
    </div>
    {error && <div role="alert" className="notice error">{t(error)}</div>}
    {!id && user.role === 'citizen' && <RecentReports/>}
    {id && !data && !error && <div className="skeleton h-52"/>}
    {c && c.status !== 'Rejected' && activeStepIdx >= 0 && <section className="panel progress-panel">
      <div className="row"><h2>{t('complaintProgress')}</h2><ReportStatus report={c}/></div>
      <ol className="status-steps">
        {TRACK_STEPS.map((step, idx) => <li key={step}
          className={idx <= activeStepIdx ? 'reached' : ''} aria-current={idx === activeStepIdx ? 'step' : undefined}>
          <span>{idx < activeStepIdx || (idx === activeStepIdx && effectiveStatus === 'Resolved') ? <Check size={16}/> : idx + 1}</span>
          {t(idx === activeStepIdx ? c.status : step)}
        </li>)}
      </ol>
    </section>}
    {c && <div className="grid-two">
      <div className="stack">
        <section className="panel stack">
          <div className="row"><strong>{c.complaintId}</strong><ReportStatus report={c}/></div>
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
          {c.resolutionDeadline && <small>{t('deadline')} · {new Date(c.resolutionDeadline).toLocaleString(lang+'-IN')}</small>}
          {c.voiceMetadata?.audioUrl && <audio src={c.voiceMetadata.audioUrl} controls className="w-full"/>}
          {c.resolutionNotes && <p>{c.resolutionNotes}</p>}
          <ValidationResultBanner key={c._id} complaintId={c._id} validationResult={c.validationResult} canAppeal={data.canVerify} onToast={addToast} onAppealed={()=>setRefresh(n=>n+1)} />
          {user.role === 'admin' && <Link className="primary" to={'/admin/verification-queue?report='+c._id}>{t('portalVerification')}</Link>}
        </section>
        <section className="panel stack history-panel"><h2 className="flex gap-2 items-center"><History size={19}/>{t('history')}</h2>
          {c.statusHistory?.map((entry,i) => <div key={entry._id || i} className="history-entry">
            <Circle size={13} className="mt-1 text-emerald-600"/><div className="min-w-0"><strong>{t(entry.toStatus)}</strong>
            {entry.changedByName && <span className="muted text-xs"> · {entry.changedByName} ({entry.changedByRole})</span>}
            <div><small>{new Date(entry.createdAt).toLocaleString(lang+'-IN')}</small></div>
            {entry.note && <p className="muted text-xs">{entry.note}</p>}</div></div>)}
        </section>
        {canReview && <section className="panel stack repair-check" id="verify-repair" tabIndex={-1}>
          <h2>{t('verifyRepair')}</h2>
          <p className="muted">{t('checkRepair')}</p>
          <fieldset className="repair-rating">
            <legend>{t('rating')}</legend>
            {[1,2,3,4,5].map(n=><label key={n}>
              <input type="radio" name="rating" checked={rating===n} onChange={() => setRating(n)} aria-label={n + ' / 5'}/>
              <Star size={25} fill={n<=rating ? 'currentColor' : 'none'}/>
            </label>)}
          </fieldset>
          <textarea className="control" aria-label={t('feedback')} placeholder={t('feedback')} maxLength={350} value={comment} onChange={e=>setComment(e.target.value)}/>
          <div className="row"><button disabled={busy} onClick={()=>verify('verify')} className="primary"><CheckCircle2 size={18}/>{t('confirmRepair')}</button>
            <button disabled={busy} onClick={()=>verify('reopen')} className="secondary"><RotateCcw size={18}/>{t('reopen')}</button></div>
        </section>}
      </div>
      <section className="panel stack">
        {image && <><h2>{t('photo')}</h2>
          {after ? <BeforeAfterSlider beforeImage={image.url} afterImage={after.url}/> : <ProtectedImage className="w-full rounded-xl object-contain bg-slate-950 max-h-[360px]" src={image.url} alt={t(c.category)}/>}
          <Coordinates position={image.geoTag}/>{image.geoTag?.capturedAt && <small>{new Date(image.geoTag.capturedAt).toLocaleString(lang+'-IN')}</small>}</>}
        <h2 className="flex gap-2 items-center"><MapPin size={19}/>{t('reportLocation')}</h2><p>{c.address}</p>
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
        <TrackingReceipt code={c.complaintId}/>
      </section>
    </div>}
  </div>;
}

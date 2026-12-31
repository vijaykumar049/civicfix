import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CategorySymbol } from '../components/ComplaintTools';
import TrackingReceipt from '../components/TrackingReceipt';
import { ArrowRight, CheckCircle2, ClipboardList, Info, MapPin, Mic, ShieldCheck, Camera, Check } from 'lucide-react';
import api from '../services/api';
import { getServerClockOffset, shiftGpsTimestamp } from '../services/gpsClock';
import { useLanguage } from '../context/LanguageContext';
import labels from '../context/labels.json';
import { useAuth } from '../context/AuthContext';
import LiveCameraCapture from '../components/LiveCameraCapture';
import LiveLocationGate, { Coordinates, useLiveLocation } from '../components/LiveLocationGate';
import ComplaintMap from '../components/ComplaintMap';

const categories = Object.keys(labels.categories.hi);
const photoErrors = ['CAPTURE_EXPIRED', 'BAD_PHOTO', 'INVALID_EVIDENCE'];
function reportError(err, fallback = 'unavailable') {
  const data = err.response?.data;
  if (data?.code === 'GPS_EXPIRED' || data?.code === 'GPS_REQUIRED') return data.error || 'gpsFailed';
  if (err.response?.status === 429) return 'tooMany';
  if (err.response?.status >= 500) return fallback;
  if (typeof data?.error === 'string') return [data.error, ...(Array.isArray(data.details) ? data.details : [])].join(' ');
  return fallback;
}

function approxMeters(a, b) {
  if (!a || !b) return Infinity;
  const dLat = (b.lat - a.lat) * 111320;
  const dLng = (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function formatPlaceDescription({ geo, address, position, isPrivate = false }) {
  if (!position) return '';
  const ward = geo?.wardName || '';
  const village = geo?.village || '';
  const mandal = geo?.mandal || '';
  const city = geo?.city || '';
  const district = geo?.district && geo.district !== city ? geo.district : '';
  const state = geo?.state || '';
  const landmark = geo?.nearestLandmark || '';
  const areaOrAddress = String(address || geo?.address || '').trim();
  if (isPrivate) {
    const publicParts = [];
    for (const label of [ward, mandal, city, district, state]) {
      if (label && !publicParts.some((p) => p.includes(label))) publicParts.push(label);
    }
    return publicParts.length ? `Reported location: ${publicParts.join(', ')}.` : '';
  }
  const parts = [];
  if (landmark) parts.push(`Near ${landmark}`);
  if (areaOrAddress) parts.push(areaOrAddress);
  for (const label of [village, ward, mandal, city, district, state]) {
    if (label && !parts.some((p) => p.includes(label))) parts.push(label);
  }
  const acc = Number.isFinite(position.accuracyMeters) ? `, ±${Math.round(position.accuracyMeters)} m` : '';
  return `Reported location: ${parts.join(', ')} (GPS ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}${acc}).`;
}

export default function ReportIssuePage() {
  const { lang, t } = useLanguage();
  const { user, addToast } = useAuth();
  const [params] = useSearchParams();
  const [category, setCategory] = useState(categories.includes(params.get('category')) ? params.get('category') : '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [privacy, setPrivacy] = useState(true);
  const [includePlaceInReport, setIncludePlaceInReport] = useState(true);
  const [consent, setConsent] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [saved, setSaved] = useState(null);
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [report, setReport] = useState(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [nearby, setNearby] = useState([]);
  const [config, setConfig] = useState({});
  const [geo, setGeo] = useState(null);
  const [recording, setRecording] = useState(false);
  const recognition = useRef(null);
  const lastGeoFix = useRef(null);
  const addressEdited = useRef(false);
  const uploadGen = useRef(0);
  const uploadPromiseRef = useRef(null);
  const live = useLiveLocation();
  const position = live.location;
  const busy = Boolean(progress);
  const photo = photos[0];
  const ready = !!(category && title.trim() && description.trim() && photo && live.isGranted && consent);
  useEffect(() => {
    api.get('/complaints/config').then(({data}) => setConfig(data)).catch(() => {});
    return () => recognition.current?.abort();
  }, []);
  useEffect(() => {
    if (!position || report || busy) return;
    const movedEnough = !lastGeoFix.current || approxMeters(lastGeoFix.current, position) >= 20;
    const accuracyImproved =
      lastGeoFix.current &&
      Number.isFinite(lastGeoFix.current.accuracyMeters) &&
      Number.isFinite(position.accuracyMeters) &&
      lastGeoFix.current.accuracyMeters - position.accuracyMeters >= 15;
    if (!movedEnough && !accuracyImproved) return;
    const controller = new AbortController();
    const { lat, lng, accuracyMeters } = position;
    api.get('/complaints/reverse-geocode', { params: { lat, lng }, signal: controller.signal })
      .then(({data}) => {
        lastGeoFix.current = { lat, lng, accuracyMeters };
        setGeo(data);
        if (!addressEdited.current && data) {
          const autoAddr = data.nearestLandmark && data.address && !data.address.includes(data.nearestLandmark)
            ? `Near ${data.nearestLandmark} — ${data.address}`
            : data.address;
          if (autoAddr) setAddress(autoAddr);
        }
      }).catch(() => {});
    return () => controller.abort();
  }, [position, report, busy]);
  useEffect(() => {
    if (!position || !category || busy || report) return;
    let active = true;
    const timer = setTimeout(() => {
      api.post('/complaints/check-duplicates', { title, description, category, lat: position.lat, lng: position.lng })
        .then(({data}) => { if (active) setNearby(data.duplicates.slice(0, 3)); }).catch(() => {});
    }, 650);
    return () => { active = false; clearTimeout(timer); };
  }, [position, category, title, description, busy, report]);
  function dictate() {
    if (recording) { recognition.current?.stop(); return; }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) { addToast(t('voiceUnavailable'), 'error'); return; }
    const rec = new Speech();
    recognition.current = rec;
    rec.lang = lang + '-IN';
    rec.onresult = e => setDescription(d => (d + ' ' + e.results[0][0].transcript).trim().slice(0,3000));
    rec.onerror = () => addToast(t('voiceUnavailable'), 'error');
    rec.onend = () => setRecording(false);
    try { rec.start(); setRecording(true); } catch { addToast(t('voiceUnavailable'), 'error'); }
  }
  function replacePhoto(next) {
    uploadGen.current++;
    uploadPromiseRef.current = null;
    setPhotos(next);
    setSaved(null);
    setUploadStatus('idle');
    setError('');
  }
  async function uploadPhotoNow(targetPhoto, targetCategory, targetPrivacy, targetDescription) {
    const gen = ++uploadGen.current;
    setUploadStatus('uploading');
    const form = new FormData();
    form.append('images', targetPhoto.file);
    form.append('category', targetCategory);
    form.append('description', targetDescription || targetCategory);
    form.append('isResidentialPrivacyProtected', String(targetPrivacy));
    try {
    const clockOffset = await getServerClockOffset(api);
    form.append('captureMetadata', JSON.stringify([{
      ticket: targetPhoto.ticket,
      capturedAt: shiftGpsTimestamp(targetPhoto.capturedAt, clockOffset),
      captureMethod: targetPhoto.captureMethod,
      geo: { ...targetPhoto.geoTag, capturedAt: shiftGpsTimestamp(targetPhoto.geoTag.capturedAt, clockOffset) },
      deviceInfo: targetPhoto.deviceInfo,
    }]));
      const { data } = await api.post('/complaints/upload', form, { timeout: 90000 });
      const image = data.images[0];
      if (uploadGen.current !== gen) return null;
      setSaved(image);
      setUploadStatus('uploaded');
      return image;
    } catch (err) {
      if (uploadGen.current === gen) {
        setUploadStatus('idle');
      }
      throw err;
    }
  }
  useEffect(() => {
    if (!photo || !category || !consent || saved || uploadPromiseRef.current || busy || report) return;
    const p = uploadPhotoNow(photo, category, privacy, description)
      .catch((err) => {
        const code = err.response?.data?.code;
        if (photoErrors.includes(code)) {
          replacePhoto([]);
          setError(reportError(err, 'retakeNeeded'));
        } else {
          setError(reportError(err));
        }
        throw err;
      })
      .finally(() => {
        if (uploadPromiseRef.current === p) uploadPromiseRef.current = null;
      });
    uploadPromiseRef.current = p;
    void p.catch(() => {});
  }, [photo, category, saved, busy, report, privacy, consent]);
  async function submit(e) {
    e.preventDefault();
    if (!ready || busy || recording) return;
    setError('');
    setProgress('checking');
    let image = saved;
    let submissionAttempted = false;
    try {
      if (!image && uploadPromiseRef.current) {
        image = await uploadPromiseRef.current;
      }
      if (!image) {
        image = await uploadPhotoNow(photo, category, privacy, description);
      }
      if (!image) throw Object.assign(new Error('retakeNeeded'), { response: { status: 400, data: { code: 'CAPTURE_EXPIRED' } } });
      setProgress('locating');
      // Synchronize device/server clocks, then request a fresh GPS reading; preserve the real reading's age.
      const freshServerFix = async () => {
        const offset = await getServerClockOffset(api);
        const reading = await live.captureFreshLocation({ force: true, maxCacheAgeMs: 5000 });
        return { ...reading, capturedAt: shiftGpsTimestamp(reading.capturedAt, offset) };
      };
      let fix = await freshServerFix();
      const buildPayload = (fix) => {
      const exact = fix.lat + ', ' + fix.lng;
      const resolvedAddress = String(address.trim() || geo?.address || exact).slice(0, 480);
      const publicPlaceLine = formatPlaceDescription({ geo, address: resolvedAddress, position: fix, isPrivate: privacy });
      const fullPlaceSummary = formatPlaceDescription({ geo, address: resolvedAddress, position: fix, isPrivate: false });
      const finalDescription = includePlaceInReport && publicPlaceLine && !description.includes(publicPlaceLine)
        ? `${description.trim()}\n\n${publicPlaceLine}`.slice(0, 3000)
        : description.trim();
      return {
        category, title: title.trim(), description: finalDescription, language: lang,
        address: resolvedAddress, village: geo?.village || '', mandal: geo?.mandal || '', city: geo?.city || user.city || 'Local area',
        district: geo?.district || '', state: geo?.state || '', wardName: geo?.wardName || 'Unassigned', wardId: geo?.wardId || null,
        images: [{ attachmentId: image.attachmentId }], attachmentIds: [image.attachmentId],
        lat: fix.lat, lng: fix.lng, isResidentialPrivacyProtected: privacy,
        submissionMetadata: {
          source: 'live_camera',
          consentAccepted: consent,
          submitLocation: fix,
          capturedPlace: {
            address: resolvedAddress,
            area: geo?.area || '',
            nearestLandmark: geo?.nearestLandmark || '',
            wardName: geo?.wardName || 'Unassigned',
            village: geo?.village || '',
            mandal: geo?.mandal || '',
            city: geo?.city || user.city || 'Local area',
            district: geo?.district || '',
            state: geo?.state || '',
            postcode: geo?.postcode || '',
            summary: fullPlaceSummary,
            source: geo?.source || 'live_gps',
          },
        }
      };
      };
      setProgress('submitting');
      submissionAttempted = true;
      let response;
      try {
        response = await api.post('/complaints', buildPayload(fix), { timeout: 120000 });
      } catch (err) {
        if (err.response?.data?.code !== 'GPS_EXPIRED') throw err;
        // Only retry after an explicit server GPS rejection; the photo remains untouched.
        setProgress('locating');
        fix = await freshServerFix();
        setProgress('submitting');
        response = await api.post('/complaints', buildPayload(fix), { timeout: 120000 });
      }
      setReport(response.data.complaint);
      window.scrollTo(0, 0);
    } catch (err) {
      const code = err.response?.data?.code;
      // A response can fail after the complaint was saved (e.g. a notification timeout).
      // Recover only the logged-in citizen's complaint linked to this exact evidence.
      if (submissionAttempted && image?.attachmentId) {
        try {
          const { data } = await api.get('/complaints/my');
          const existing = data.complaints?.find(c => c.images?.some(img => String(img.attachmentId) === String(image.attachmentId)));
          if (existing) { setReport(existing); window.scrollTo(0, 0); return; }
        } catch { /* Keep original error if receipt verification is unavailable. */ }
      }
      if (photoErrors.includes(code)) {
        replacePhoto([]);
        setError(reportError(err, 'retakeNeeded'));
      } else if (['gpsFailed','gpsDenied','secureOnly'].includes(err.message)) setError(err.message);
      else setError(reportError(err));
    } finally { setProgress(''); }
  }
  if (report) {
    const manual = report.validationResult?.status === 'NEEDS_MANUAL_REVIEW';
    return <div className="page" style={{maxWidth:720}}><section className="panel stack text-center items-center">
      <span className="badge-icon"><CheckCircle2 size={38}/></span>
      <h1>{t(manual ? 'pendingReview' : 'submitted')}</h1><p>{t(manual ? 'pendingInfo' : 'readyInfo')}</p>
      <TrackingReceipt code={report.complaintId}/>
      <Coordinates position={report.submissionMetadata?.submitLocation}/>
      {(report.submissionMetadata?.capturedPlace?.summary || report.address) && (
        <p className="muted text-sm">{report.submissionMetadata?.capturedPlace?.summary || report.address}</p>
      )}
      <div className="row"><Link className="primary" to={'/track/' + report.complaintId}>{t('viewTimeline')}<ArrowRight size={17}/></Link>
        <Link className="secondary" to="/dashboard">{t('navDashboard')}</Link></div>
    </section></div>;
  }
  const capturedSummary = formatPlaceDescription({ geo, address, position, isPrivate: privacy });
  const checklist = [
    ['details', ClipboardList, !!(category && title.trim() && description.trim())],
    ['liveGps', MapPin, live.isGranted],
    ['photo', Camera, !!photo],
    ['confirmShort', ShieldCheck, consent],
  ];
  function chooseCategory(value) {
    if (value === category) return;
    setCategory(value);
    if (saved || uploadStatus !== 'idle') replacePhoto([]);
  }
  const completed = checklist.filter(([, , done]) => done).length;
  const next = checklist.find(([, , done]) => !done)?.[0];
  function jumpTo(key) {
    const section = document.getElementById('report-' + key);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  return <form className="page report-form" onSubmit={submit}>
    <div className="row page-intro">
      <div><h1>{t('quickReport')}</h1><p className="muted mt-1">{t('reportPrompt')}</p></div>
      <div className="step-count">
        <label htmlFor="progress-report">{t('stepsDone')} <strong>{completed} / {checklist.length}</strong></label>
        <progress id="progress-report" max={checklist.length} value={completed}/>
      </div>
    </div>
    <div className="checklist" role="group" aria-label={t('checklist')}>
      {checklist.map(([key,Icon,done]) => <button type="button" key={key} className={done ? 'checked' : ''}
        aria-current={key === next ? 'step' : undefined} onClick={() => jumpTo(key)}>
        <span>{done ? <Check size={17}/> : <Icon size={18}/>}</span>
        {t(key)}{done && <span className="sr-only">{t('doneStep')}</span>}
      </button>)}
    </div>
    <div className="grid-two">
      <section id="report-details" tabIndex={-1} className="stack panel">
        <h2 className="flex gap-2 items-center"><ClipboardList size={20}/>{t('details')}</h2>
        <div className="category-shortcuts" role="group" aria-label={t('commonIssues')}>
          {[['Potholes','roadShort'],['Garbage accumulation','wasteShort'],['Damaged streetlights','lightShort'],['Water leakage','waterShort']].map(([value,label]) =>
            <button type="button" disabled={busy} key={value} aria-pressed={category === value} onClick={() => chooseCategory(value)}>
              <CategorySymbol category={value}/>{t(label)}
            </button>)}
        </div>
        <label className="field">{t('category')}<select required disabled={busy} value={category} onChange={e => chooseCategory(e.target.value)}>
          <option value="">{t('choose')}</option>{categories.map(c => <option value={c} key={c}>{t(c)}</option>)}
        </select></label>
        <label className="field">{t('title')}<input name="title" placeholder={t('titleHint')} required disabled={busy} maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label className="field"><span className="row">{t('description')}<small aria-hidden="true">{description.length} / 3000</small></span><textarea name="description" required disabled={busy} rows={4} placeholder={t('descriptionHint')} maxLength={3000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <div className="row">
          <button type="button" className="link self-start" disabled={busy} onClick={dictate}><Mic size={17}/>{t(recording?'stop':'voice')}</button>
        </div>
        <hr style={{borderColor:'var(--border)'}}/>
        <div id="report-liveGps" tabIndex={-1}>
          <LiveLocationGate {...live} onRequestLocation={live.requestLocation} disabled={busy} maxAccuracy={config.maxGpsAccuracyMeters}/>
        </div>
        {position && <ComplaintMap center={[position.lat, position.lng]} zoom={16} heightClass="h-[225px]" selectedPosition={position} accuracyRadiusMeters={position.accuracyMeters}/>}
        {position && geo && (
          <div className="notice flex-col items-start gap-1">
            <strong className="flex items-center gap-1.5 text-xs"><MapPin size={14}/>{t('capturedPlace')}</strong>
            {geo.nearestLandmark && (
              <span className="text-xs"><strong>{t('nearestLandmark')}:</strong> {geo.nearestLandmark}</span>
            )}
            <span className="text-xs">{geo.address}</span>
            <span className="text-xs opacity-85">
              {[
                geo.village ? `${t('village')}: ${geo.village}` : '',
                geo.wardName ? `${t('ward')}: ${geo.wardName}` : '',
                geo.mandal ? `${t('mandal')}: ${geo.mandal}` : '',
                geo.city && geo.city !== geo.village ? `${t('city')}: ${geo.city}` : '',
                geo.district ? `${t('district')}: ${geo.district}` : '',
                geo.state ? `${t('state')}: ${geo.state}` : '',
              ].filter(Boolean).join(' · ')}
            </span>
          </div>
        )}
        <label className="field">{t('landmark')}<input value={address} disabled={busy} maxLength={480} onChange={e => { addressEdited.current = Boolean(e.target.value.trim()); setAddress(e.target.value); }} placeholder={geo?.address || t('optional')}/></label>
        {nearby.length > 0 && <div className="stack"><strong>{t('similar')}</strong>{nearby.map(d=><Link key={d.complaintCode} className="link" to={'/track/' + d.complaintCode}>{d.title} · {d.complaintCode}</Link>)}</div>}
      </section>
      <section className="stack panel" id="report-photo" tabIndex={-1}>
        <LiveCameraCapture
          photos={photos}
          onChange={replacePhoto}
          disabled={busy}
          locationGranted={live.isGranted}
          captureFreshLocation={live.captureFreshLocation}
          onRequestLocation={live.requestLocation}
          uploadStatus={uploadStatus}
        />
        <hr style={{borderColor:'var(--border)'}}/>
        <h2 id="report-confirmShort" tabIndex={-1} className="flex gap-2 items-center"><ShieldCheck size={20}/>{t('reviewPrivacy')}</h2>
        <label className="check"><input type="checkbox" checked={includePlaceInReport} disabled={busy} onChange={e=>setIncludePlaceInReport(e.target.checked)}/>
          <span>{t('describeLocationInReport')}{privacy && <span className="block muted text-xs mt-0.5">{t('placeSummaryHintPrivate')}</span>}</span></label>
        <label className="check"><input type="checkbox" checked={privacy} disabled={busy || !!saved || uploadStatus === 'uploading'} onChange={e=>setPrivacy(e.target.checked)}/>{t('privacy')}</label>
        {includePlaceInReport && capturedSummary && <small className="location-preview">{capturedSummary}</small>}
        <label className="check"><input type="checkbox" required disabled={busy} checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('consent')}</label>
        <div className="notice"><Info size={19}/>{t('limitations')}</div>
        {error && <p className="notice error" role="alert">{t(error)}</p>}
        {next && <button type="button" className="link next-task" onClick={() => jumpTo(next)}>
          {t('nextTask')} · {t(next)}<ArrowRight size={16}/></button>}
        <button type="submit" className="primary" disabled={!ready || busy || recording} aria-live="polite"><ShieldCheck size={19}/>{t(progress || 'submit')}</button>
      </section>
    </div>
  </form>;
}

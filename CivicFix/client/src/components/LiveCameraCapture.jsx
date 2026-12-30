import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, SwitchCamera, RotateCcw, CheckCircle2, Zap, Loader2 } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { Coordinates } from './LiveLocationGate';

async function openCameraStream(side) {
  const attempts = [
    { video: { facingMode: { ideal: side }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false },
    { video: { facingMode: { ideal: side } }, audio: false },
    { video: true, audio: false },
  ];
  let lastError;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(err?.name)) {
        throw err;
      }
    }
  }
  throw lastError || new Error('cameraError');
}

function waitForVideoReady(videoEl) {
  return new Promise((resolve, reject) => {
    if (!videoEl) return reject(new Error('cameraError'));
    let done = false;
    const finish = () => {
      if (done) return;
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        done = true;
        cleanup();
        resolve();
      }
    };
    const onError = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error('cameraError'));
    };
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) resolve();
      else reject(new Error('cameraError'));
    }, 5000);
    const cleanup = () => {
      clearTimeout(timer);
      videoEl.removeEventListener('loadedmetadata', finish);
      videoEl.removeEventListener('canplay', finish);
      videoEl.removeEventListener('playing', finish);
      videoEl.removeEventListener('error', onError);
    };
    videoEl.addEventListener('loadedmetadata', finish);
    videoEl.addEventListener('canplay', finish);
    videoEl.addEventListener('playing', finish);
    videoEl.addEventListener('error', onError);
    videoEl.play().catch(() => {});
    finish();
  });
}

export default function LiveCameraCapture({
  photos,
  onChange,
  locationGranted,
  captureFreshLocation,
  onRequestLocation = null,
  uploadStatus = 'idle',
  disabled = false,
}) {
  const { t } = useLanguage();
  const video = useRef(null);
  const media = useRef(null);
  const session = useRef(null);
  const generation = useRef(0);
  const quickTimer = useRef(null);
  const shutterBtn = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [mode, setMode] = useState('idle');
  const [quickPending, setQuickPending] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const photo = photos[0];

  const stop = useCallback(() => {
    generation.current++;
    if (quickTimer.current) {
      clearTimeout(quickTimer.current);
      quickTimer.current = null;
    }
    setQuickPending(false);
    media.current?.getTracks().forEach(track => track.stop());
    media.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden && media.current) { stop(); setMode('idle'); } };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); stop(); };
  }, [stop]);

  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const capture = useCallback(async () => {
    if (mode !== 'live') return;
    const current = generation.current;
    if (quickTimer.current) {
      clearTimeout(quickTimer.current);
      quickTimer.current = null;
    }
    setQuickPending(false);
    setMode('capturing');
    setError('');
    try {
      const v = video.current;
      const trackLive = media.current?.getVideoTracks().some(tr => tr.readyState === 'live');
      if (!v?.videoWidth || !v.videoHeight || !trackLive) throw new Error('cameraError');
      if (!session.current || session.current.localExpiresAt <= Date.now()) throw new Error('retakeNeeded');

      // Snap the live frame immediately so shutter is instant before awaiting GPS.
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      const capturedAt = new Date().toISOString();
      canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);

      const blobPromise = new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
      const locPromise = captureFreshLocation({ maxCacheAgeMs: 25000 });

      const [blob, geoTag] = await Promise.all([blobPromise, locPromise]);
      if (generation.current !== current) return;
      if (!blob || blob.size > 5242880) throw new Error('cameraError');

      const activeTicket = session.current.ticket;
      stop();
      setMode('idle');
      onChange([{
        ticket: activeTicket,
        file: new File([blob], 'live.jpg', { type: 'image/jpeg' }),
        capturedAt,
        geoTag,
        captureMethod: 'getUserMedia',
        deviceInfo: {
          language: navigator.language,
          platform: navigator.platform || '',
          screenResolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
        },
      }]);
    } catch (err) {
      if (generation.current !== current) return;
      stop();
      setMode('idle');
      setError(['gpsDenied', 'gpsFailed', 'secureOnly', 'retakeNeeded'].includes(err.message) ? err.message : 'cameraError');
    }
  }, [mode, captureFreshLocation, onChange, stop]);

  useEffect(() => {
    if (mode !== 'live') return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        capture();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, capture]);

  async function start(side = facing, { quick = false } = {}) {
    stop();
    const current = generation.current;
    setError('');
    setFacing(side);
    setMode('opening');
    setQuickPending(quick);
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('cameraError');
      if (!locationGranted && onRequestLocation) {
        onRequestLocation().catch?.(() => {});
      }
      const [ticketRes, stream] = await Promise.all([
        api.post('/complaints/capture-session'),
        openCameraStream(side),
      ]);
      if (current !== generation.current || !video.current || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        if (current === generation.current) {
          setQuickPending(false);
          setMode('idle');
        }
        return;
      }
      const expires = Date.parse(ticketRes.data.expiresAt);
      const issued = Date.parse(ticketRes.data.serverTime);
      // A skewed device clock must not prematurely expire a server-issued camera ticket.
      session.current = { ...ticketRes.data, localExpiresAt: Number.isFinite(issued)
        ? Date.now() + Math.max(0, expires - issued) : expires };
      media.current = stream;
      video.current.srcObject = stream;
      await waitForVideoReady(video.current);
      if (generation.current !== current) return;
      setMode('live');
      if (quick) {
        quickTimer.current = setTimeout(() => {
          if (generation.current === current) {
            // Trigger capture once stream is live and stabilized.
            shutterBtn.current?.click();
          }
        }, 900);
      }
    } catch (err) {
      if (current !== generation.current) return;
      stop();
      setMode('idle');
      setError(!window.isSecureContext ? 'secureOnly' : err.isAxiosError ? 'unavailable' : 'cameraError');
    }
  }

  return <div className="stack">
    <h2 className="flex items-center gap-2"><Camera size={20}/>{t('photo')}</h2>
    {!photo && mode === 'idle' && <div className="camera-hint">
      <span className="badge-icon"><Camera size={26}/></span><p className="muted">{t('cameraHint')}</p>
    </div>}
    <div className={mode === 'idle' ? 'hidden' : 'relative'}>
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        onClick={() => { if (mode === 'live' && !disabled) capture(); }}
        className="rounded-xl bg-slate-950 w-full max-h-[360px] object-contain cursor-pointer"
      />
      {mode === 'live' && (
        <div className="mt-1.5 text-xs muted flex items-center justify-between gap-2">
          <span>{quickPending ? t('autoCapturing') : t('tapToCapture')}</span>
        </div>
      )}
    </div>
    {photo ? <>
      {preview && <img src={preview} alt={t('photo')} className="rounded-xl w-full object-contain max-h-[340px] bg-slate-950" />}
      <div className="row"><span className="link"><CheckCircle2 size={17}/>{t('photoReady')}</span>
        <button type="button" disabled={disabled} className="secondary" onClick={() => { onChange([]); start(facing); }}><RotateCcw size={16}/>{t('retake')}</button></div>
      {uploadStatus === 'uploading' && (
        <span className="text-xs muted flex items-center gap-1.5"><Loader2 size={14} className="animate-spin"/>{t('uploadingPhoto')}</span>
      )}
      {uploadStatus === 'uploaded' && (
        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={14}/>{t('photoUploaded')}</span>
      )}
      <Coordinates position={photo.geoTag}/><small>{new Date(photo.capturedAt).toLocaleString()}</small>
    </> : mode === 'idle' ? (
      <div className="flex gap-2 flex-wrap">
        <button className="primary flex-1" type="button" disabled={disabled} onClick={() => start(facing, { quick: true })}>
          <Zap size={18}/>{t('quickCapture')}
        </button>
        <button className="secondary" type="button" disabled={disabled} onClick={() => start(facing, { quick: false })}>
          <Camera size={19}/>{t('openCamera')}
        </button>
      </div>
    ) :
      <div className="flex gap-2 flex-wrap">
        <button ref={shutterBtn} type="button" className="primary flex-1" disabled={mode !== 'live' || disabled} onClick={capture}>
          <Camera size={18}/>{t(mode === 'live' ? 'capture' : 'pleaseWait')}
        </button>
        <button type="button" className="secondary" disabled={mode !== 'live'} aria-label={t('switchCam')} title={t('switchCam')} onClick={() => start(facing === 'environment' ? 'user' : 'environment')}><SwitchCamera size={19}/></button>
        <button type="button" className="secondary" onClick={() => { stop(); setMode('idle'); }}>{t('cancel')}</button>
      </div>}
    {error && <div className="notice error" role="alert">{t(error)}</div>}
  </div>;
}

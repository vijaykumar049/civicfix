import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wrench, MapPin, Upload, CheckCircle2, MessageSquare, Clock, Bell, CheckCheck } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import BeforeAfterSlider from '../components/BeforeAfterSlider';
import LiveLocationGate, { useLiveLocation } from '../components/LiveLocationGate';
import LiveCameraCapture from '../components/LiveCameraCapture';
import ProtectedImage from '../components/ProtectedImage';
import { getServerClockOffset, shiftGpsTimestamp } from '../services/gpsClock';

export default function WorkerDashboard() {
  const { t } = useLanguage();
  const { user, addToast, revision, unreadCount, notifications, markNotificationRead, markAllRead } = useAuth();
  const [data, setData] = useState({ tasks: [], stats: {} });
  const [taskTab, setTaskTab] = useState('all'); // all | active | pending_verification | resolved
  const [loading, setLoading] = useState(true);
  const [activeTask, setActiveTask] = useState(null);
  const [resNote, setResNote] = useState('');
  const [capturedAfterPhotos, setCapturedAfterPhotos] = useState([]);
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [chatMsg, setChatMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const liveLocation = useLiveLocation();
  const uploadReceipt = useRef(null);

  const loadTasks = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/worker/tasks');
      setData(res.data);
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks(revision > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const acknowledgeTask = async (task) => {
    setBusy(true);
    try {
      await api.patch(`/worker/tasks/${task._id}/acknowledge`, {
        note: `Assignment acknowledged by ${user?.name || 'worker'}.`,
      });
      addToast(`Assignment ${task.complaintId} acknowledged (Status: Assigned)`, 'success');
      await loadTasks();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateProgress = async (task, nextStatus) => {
    if (nextStatus === 'Pending Verification') {
      if (!liveLocation.isGranted) {
        addToast('Please enable live GPS location before submitting completion evidence.', 'error');
        return;
      }
      if (capturedAfterPhotos.length !== 1) {
        addToast('Please capture one live geo-tagged completion photo.', 'error');
        return;
      }
    }

    setBusy(true);
    try {
      let uploaded = [];
      let attachmentIds = [];
      if (capturedAfterPhotos.length > 0 && nextStatus === 'Pending Verification') {
        setUploadStatus('uploading');
        const photoKey = capturedAfterPhotos[0].ticket;
        const receipt = uploadReceipt.current;
        if (receipt?.taskId === task._id && receipt.photoKey === photoKey) {
          ({ uploaded, attachmentIds } = receipt);
        } else {
        const offset = await getServerClockOffset(api);
        const form = new FormData();
        const meta = capturedAfterPhotos.map((p) => ({
          ticket: p.ticket,
          capturedAt: shiftGpsTimestamp(p.capturedAt, offset),
          captureMethod: p.captureMethod,
          deviceInfo: p.deviceInfo,
          geo: { ...p.geoTag, capturedAt: shiftGpsTimestamp(p.geoTag.capturedAt, offset) },
        }));
        capturedAfterPhotos.forEach((p) => form.append('images', p.file));
        form.append('captureMetadata', JSON.stringify(meta));
        form.append('purpose', 'resolution_evidence');
        form.append('category', task.category || '');
        const upRes = await api.post('/complaints/upload', form, {
          headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90000,
        });
        setUploadStatus('uploaded');
        uploaded = upRes.data.images.map((i) => ({
          attachmentId: i.attachmentId,
          url: i.url,
          caption: 'Live field resolution proof',
          geoTag: i.geoTag,
          captureMethod: i.captureMethod,
          deviceInfo: i.deviceInfo,
          hasExifGeoTag: i.hasExifGeoTag,
        }));
        attachmentIds = upRes.data.images.map((i) => i.attachmentId).filter(Boolean);
        uploadReceipt.current = { taskId: task._id, photoKey, uploaded, attachmentIds };
        }
        setUploadStatus('uploaded');
      }

      const finalNote = String(resNote || '').trim() || (nextStatus === 'Pending Verification' ? 'Problem solved on site — verified with live GPS and camera photo.' : `Status updated to ${nextStatus} by field worker.`);
      const res = await api.patch(`/worker/tasks/${task._id}/progress`, {
        status: nextStatus,
        note: finalNote,
        resolutionNotes: nextStatus === 'Pending Verification' ? finalNote : resNote,
        resolutionImages: uploaded,
        attachmentIds,
      }, { timeout: 120000 });

      const updated = res.data.complaint;
      if (updated?.resolutionVerification?.status === 'FAILED') {
        addToast(`Verification failed & task reopened: ${updated.resolutionVerification.reason}`, 'error');
      } else if (nextStatus === 'Pending Verification') {
        addToast(`Completion photo uploaded for ${task.complaintId}! Municipal Officer notified.`, 'success');
      } else {
        addToast(`Task ${task.complaintId} marked ${updated?.status || nextStatus}`, 'success');
      }
      uploadReceipt.current = null;
      setActiveTask(null);
      setCapturedAfterPhotos([]);
      setUploadStatus('idle');
      setResNote('');
      await loadTasks();
    } catch (err) {
      setUploadStatus('error');
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendOfficerNote = async (taskId) => {
    if (!chatMsg.trim()) return;
    try {
      await api.post(`/worker/tasks/${taskId}/message`, { message: chatMsg });
      setChatMsg('');
      addToast('Message sent to supervising officer.', 'success');
      await loadTasks();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="staff-workspace max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="workspace-title">
        <span className="text-xs font-semibold uppercase tracking-wider">{t('portalWorker')}</span>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('workerTitle')}</h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
          {user?.name} · {t('alertsUnread')} ({unreadCount})
        </p>
      </div>

      {/* Main Assignment Notifications Panel */}
      {notifications.length > 0 && (
        <div className="civic-card p-4 space-y-2.5 border-l-4 border-l-amber-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" />
              {t('workAlerts')} ({unreadCount})
            </h2>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllRead().catch(() => {})}
                className="text-xs font-semibold text-[var(--primary)] flex items-center gap-1 hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" /> {t('markAllRead')}
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {notifications.slice(0, 5).map((n) => (
              <div
                key={n._id}
                className={`p-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
                  n.isRead ? 'bg-slate-50 dark:bg-slate-800/50' : 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800'
                }`}
              >
                <div>
                  <div className="font-bold">{n.title}</div>
                  <div className="text-slate-600 dark:text-slate-300">{n.message}</div>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n._id).catch(() => {})}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-semibold"
                  >
                    Got it
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Assigned Tasks', val: data.stats.total || 0, icon: Wrench, color: 'text-[var(--primary)]' },
          { label: 'Needs Acknowledge', val: data.stats.needsAcknowledge || 0, icon: Clock, color: 'text-amber-600' },
          { label: 'In Progress', val: data.stats.inProgress || 0, icon: Wrench, color: 'text-indigo-500' },
          { label: 'Pending Verification', val: data.stats.pendingVerification || 0, icon: Upload, color: 'text-violet-600' },
          { label: 'Resolved', val: data.stats.completed || 0, icon: CheckCircle2, color: 'text-[#10B981]' },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="civic-card p-4 flex items-center gap-3">
              <Icon className={`w-5 h-5 ${k.color}`} />
              <div>
                <div className="text-xl font-display font-bold">{loading ? '...' : k.val}</div>
                <div className="text-[11px] text-slate-500">{k.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Task Filter Tabs */}
      {(() => {
        const allTasks = data.tasks || [];
        const activeTasks = allTasks.filter((t) => ['Approved', 'Verified', 'Assigned', 'In Progress', 'Reopened'].includes(t.status));
        const pendingVerTasks = allTasks.filter((t) => t.status === 'Pending Verification');
        const resolvedTasks = allTasks.filter((t) => ['Resolved', 'Citizen Verified'].includes(t.status));
        const visibleTasks =
          taskTab === 'active'
            ? activeTasks
            : taskTab === 'pending_verification'
            ? pendingVerTasks
            : taskTab === 'resolved'
            ? resolvedTasks
            : allTasks;

        return (
          <>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All Tasks (${allTasks.length})` },
                { id: 'active', label: `Active Work (${activeTasks.length})` },
                { id: 'pending_verification', label: `Pending Verification (${pendingVerTasks.length})` },
                { id: 'resolved', label: `Resolved (${resolvedTasks.length})` },
              ].map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setTaskTab(tb.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                    taskTab === tb.id
                      ? 'bg-[#00715e] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tb.label}
                </button>
              ))}
            </div>

            {/* Task Cards */}
            <div className="space-y-4">
              {visibleTasks.length === 0 && !loading && (
                <div className="civic-card p-6 text-center text-xs text-slate-500">
                  No tasks in this category yet.
                </div>
              )}
              {visibleTasks.map((t) => (
          <div key={t._id} className="civic-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <Link to={`/track/${t.complaintId}`} className="font-mono font-bold text-[var(--primary)] hover:underline">
                    {t.complaintId}
                  </Link>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-semibold ${
                      t.priority === 'Emergency'
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {t.priority === 'Emergency' ? '🚨 EMERGENCY' : t.priority}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                    {t.status}
                  </span>
                </div>
                <h3 className="font-display font-semibold text-base mt-1">{t.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{t.description}</p>
                {t.completionVerification?.status === 'Rework Requested' && t.completionVerification.note && (
                  <div className="mt-2 p-2.5 rounded-xl text-xs font-medium bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
                    <strong>Rework Ordered by Municipal Officer:</strong> {t.completionVerification.note}
                  </div>
                )}
                {t.resolutionVerification?.reason && t.resolutionVerification.status !== 'Pending' && (
                  <div
                    className={`mt-2 p-2 rounded-xl text-[11px] font-medium ${
                      t.resolutionVerification.status === 'VERIFIED'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <strong>Before/After Verification ({t.resolutionVerification.status}):</strong>{' '}
                    {t.resolutionVerification.reason}
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-2">
                  <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>{t.address} ({t.wardName}, {t.city})</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['Approved', 'Verified'].includes(t.status) || t.assignment?.status === 'Pending Acknowledgement') && (
                  <button
                    onClick={() => acknowledgeTask(t)}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    Acknowledge Assignment
                  </button>
                )}
                {['Assigned', 'Reopened'].includes(t.status) && (
                  <button
                    onClick={() => updateProgress(t, 'In Progress')}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-[#00715e] text-white text-xs font-semibold"
                  >
                    Start Work (In Progress)
                  </button>
                )}
                {['Assigned', 'In Progress', 'Reopened'].includes(t.status) && (
                  <button
                    onClick={() => {
                      uploadReceipt.current = null;
                      setActiveTask(t);
                      setCapturedAfterPhotos([]);
                      setUploadStatus('idle');
                      setResNote('');
                    }}
                    className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" /> Finish &amp; Upload Solved Photo
                  </button>
                )}
                {t.status === 'Pending Verification' && (
                  <span className="px-3 py-2 rounded-xl bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300 text-xs font-semibold">
                    Awaiting Officer Verification
                  </span>
                )}
              </div>
            </div>

            {/* Show original evidence even before the first repair. */}
            {(t.images?.length > 0 || t.resolutionImages?.length > 0) && (
              <div className="max-w-md">
                {t.images?.length > 0 && t.resolutionImages?.length > 0 ? (
                  <BeforeAfterSlider beforeImage={t.images[0].url} afterImage={t.resolutionImages.at(-1).url} />
                ) : (
                  <>
                    <p className="text-xs font-semibold mb-2">{t.images?.length ? 'Original complaint photo' : 'Completion photo'}</p>
                    <ProtectedImage src={t.images?.[0]?.url || t.resolutionImages?.at(-1)?.url} alt="Task evidence" className="w-full h-48 rounded-xl object-contain" />
                  </>
                )}
              </div>
            )}

            {/* Officer communication thread */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5 text-slate-500">
                <MessageSquare className="w-3.5 h-3.5" /> Officer Communication
              </div>
              {t.assignment?.workerNotes?.length > 0 && (
                <div className="space-y-1">
                  {t.assignment.workerNotes.slice(-3).map((wn, i) => (
                    <div key={i} className="text-xs bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                      <strong>{wn.authorName}:</strong> {wn.message}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatMsg}
                  onChange={(e) => setChatMsg(e.target.value)}
                  placeholder="Send site update to supervising officer..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  onClick={() => sendOfficerNote(t._id)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
          </>
        );
      })()}

      {/* Completion Upload Modal (Live Geo-Tagged After Photo) */}
      {activeTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="civic-card max-w-xl w-full p-6 space-y-4 my-8">
            <h3 className="font-display text-lg font-bold">
              Finish Work &amp; Upload Problem-Solved Photo • {activeTask.complaintId}
            </h3>
            <p className="text-xs text-slate-500">
              Turn on live GPS tracking and capture a live photo of the solved problem. Once uploaded, the Municipal Officer is immediately notified to review your activity and close the complaint.
            </p>
            <LiveLocationGate
              location={liveLocation.location}
              status={liveLocation.status}
              errorMessage={liveLocation.errorMessage}
              isTracking={liveLocation.isTracking}
              onRequestLocation={liveLocation.requestLocation}
              maxAccuracy={150}
            />
            <textarea
              rows={2}
              value={resNote}
              onChange={(e) => setResNote(e.target.value)}
              placeholder="Describe the repair completed (e.g., Pothole repaired / Drain cleared / Streetlight replaced)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <LiveCameraCapture
              photos={capturedAfterPhotos}
              onChange={setCapturedAfterPhotos}
              locationGranted={liveLocation.isGranted}
              captureFreshLocation={liveLocation.captureFreshLocation}
              onRequestLocation={liveLocation.requestLocation}
              uploadStatus={uploadStatus}
              disabled={busy}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  uploadReceipt.current = null;
                  setActiveTask(null);
                  setCapturedAfterPhotos([]);
                  setUploadStatus('idle');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => updateProgress(activeTask, 'Pending Verification')}
                disabled={busy || !liveLocation.isGranted || capturedAfterPhotos.length < 1}
                className="px-5 py-2 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold disabled:opacity-60"
              >
                {busy ? 'Uploading Photo & Notifying Officer...' : 'Finish Work & Notify Officer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

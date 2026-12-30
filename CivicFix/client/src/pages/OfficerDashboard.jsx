import ProtectedImage from '../components/ProtectedImage';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, AlertTriangle, CheckCircle2, UserCheck, Clock, Flag, ScanSearch, ShieldCheck, ShieldAlert, Eye, XCircle, MapPin, Bell, CheckCheck } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import api, { extractErrorMessage } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import ImageVerificationCard, { imageCheck } from '../components/ImageVerificationCard';
import ComplaintMap from '../components/ComplaintMap';
import BeforeAfterSlider from '../components/BeforeAfterSlider';

const REJECTION_PRESETS = [
  'Insufficient visual evidence / blurred image',
  'Duplicate of an already active report',
  'Outside municipal department jurisdiction',
  'Issue already resolved on site',
];

export default function OfficerDashboard() {
  const { t } = useLanguage();
  const { addToast, revision, unreadCount, notifications, markNotificationRead, markAllRead } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState('all'); // all | submitted | approved | pending_verification | overdue | duplicates | suspicious | rejected
  const [inspectComplaint, setInspectComplaint] = useState(null);
  const [completionComplaint, setCompletionComplaint] = useState(null);
  const [completionNote, setCompletionNote] = useState('');
  const [requiredWorkerType, setRequiredWorkerType] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [workerId, setWorkerId] = useState('');
  const [priority, setPriority] = useState('High');
  const [instructions, setInstructions] = useState('');
  const [allowCrossWard, setAllowCrossWard] = useState(false);
  const [busy, setBusy] = useState(false);

  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);

  const loadOverview = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/officer/overview');
      setData(res.data);
      if (res.data.workers?.length > 0 && !workerId) {
        setWorkerId(res.data.workers[0]._id);
      }
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview(revision > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const getDefaultWorkerType = (c) =>
    c?.requiredWorkerType ||
    data?.categoryWorkerTypeMap?.[c?.category] ||
    data?.workerTypes?.[0] ||
    'General Field Technician';

  const openInspectModal = (c) => {
    setInspectComplaint(c);
    setRequiredWorkerType(getDefaultWorkerType(c));
    setVerifyNote(c.officerVerification?.note || '');
    setRejectionReason(c.officerVerification?.rejectionReason || '');
  };

  const openAssignModal = (c) => {
    setSelectedComplaint(c);
    setPriority(c.priority);
    const reqType = getDefaultWorkerType(c);
    setRequiredWorkerType(reqType);
    setAllowCrossWard(false);
    const workers = data?.workers || [];
    const compWardId = c.wardId?._id || c.wardId;
    const exactMatch = compWardId
      ? workers.find(
          (w) =>
            String(w.wardId?._id || w.wardId) === String(compWardId) &&
            w.workerType === reqType
        )
      : null;
    const wardMatch = compWardId
      ? workers.find((w) => String(w.wardId?._id || w.wardId) === String(compWardId))
      : null;
    const chosen = exactMatch || wardMatch || workers[0];
    if (chosen) setWorkerId(chosen._id);
  };

  const handleVerifyOrReject = async (decision, openAssignAfter = false) => {
    if (!inspectComplaint) return;
    setBusy(true);
    try {
      const res = await api.patch(`/officer/complaints/${inspectComplaint._id}/verify`, {
        decision,
        requiredWorkerType,
        rejectionReason,
        note: verifyNote,
      });
      const updated = res.data.complaint;
      addToast(
        decision !== 'reject'
          ? `${inspectComplaint.complaintId} approved (${requiredWorkerType})`
          : `${inspectComplaint.complaintId} rejected`,
        decision !== 'reject' ? 'success' : 'error'
      );
      setInspectComplaint(null);
      await loadOverview(true);
      if (decision !== 'reject' && openAssignAfter && updated) {
        openAssignModal(updated);
      }
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCompletion = async (decision) => {
    if (!completionComplaint) return;
    setBusy(true);
    try {
      await api.patch(`/officer/complaints/${completionComplaint._id}/verify-completion`, {
        decision,
        note: completionNote,
        reason: completionNote,
      });
      addToast(
        decision === 'resolve'
          ? `${completionComplaint.complaintId} verified and marked Resolved!`
          : `${completionComplaint.complaintId} sent back to field worker for rework.`,
        decision === 'resolve' ? 'success' : 'info'
      );
      setCompletionComplaint(null);
      setCompletionNote('');
      await loadOverview(true);
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignWorker = async (e) => {
    e.preventDefault();
    if (!selectedComplaint || !workerId) return;
    setBusy(true);
    try {
      await api.post(`/officer/complaints/${selectedComplaint._id}/assign`, {
        workerId,
        priority,
        instructions,
        workerType: requiredWorkerType,
        allowCrossWard,
        awaitAcknowledgement: true,
      });
      addToast(`Worker dispatched for ${selectedComplaint.complaintId} (awaiting acknowledgement)`, 'success');
      setSelectedComplaint(null);
      setInstructions('');
      setAllowCrossWard(false);
      await loadOverview(true);
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewStatus = async (complaint, nextStatus, nextPriority) => {
    try {
      await api.patch(`/officer/complaints/${complaint._id}/review`, {
        status: nextStatus,
        priority: nextPriority || complaint.priority,
      });
      addToast(`${complaint.complaintId} updated to ${nextStatus}`, 'success');
      await loadOverview();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleImageDecision = async (complaint, decision) => {
    try {
      await api.patch(`/officer/complaints/${complaint._id}/verify-authenticity`, {
        decision,
        note: decision === 'Flagged Fake' ? 'Evidence flagged during officer authenticity check.' : 'Photo verified by officer.',
      });
      addToast(`${complaint.complaintId}: ${decision}`, decision === 'Flagged Fake' ? 'error' : 'success');
      await loadOverview();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleScanFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await api.post('/ai/verify-image', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setScanResult(res.data);
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/officer/export/csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'civicfix-department-report.csv';
      a.click();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const list =
    filterTab === 'overdue'
      ? data?.overdueComplaints || []
      : filterTab === 'submitted'
      ? (data?.complaints || []).filter((c) => ['Submitted', 'Under Review'].includes(c.status))
      : filterTab === 'approved'
      ? (data?.complaints || []).filter((c) => ['Approved', 'Verified'].includes(c.status))
      : filterTab === 'pending_verification'
      ? (data?.complaints || []).filter((c) => c.status === 'Pending Verification')
      : filterTab === 'resolved'
      ? (data?.complaints || []).filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status))
      : filterTab === 'rejected'
      ? (data?.complaints || []).filter((c) => c.status === 'Rejected')
      : filterTab === 'duplicates'
      ? (data?.complaints || []).filter((c) => c.isDuplicateFlagged)
      : filterTab === 'suspicious'
      ? (data?.complaints || []).filter(
          (c) =>
            ['Needs Review', 'Suspicious'].includes(c.imageVerification?.verificationStatus) ||
            c.imageVerification?.officerReviewStatus === 'Flagged Fake'
        )
      : data?.complaints || [];

  return (
    <div className="staff-workspace max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="workspace-title flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            {t('portalOfficer')} · {t('alertsUnread')} ({unreadCount})
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('officerTitle')}</h1>
        </div>
        <button
          onClick={handleExportCsv}
          className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#00715e]"
        >
          <Download className="w-4 h-4" /> {t('csvExport')}
        </button>
      </div>

      {/* Officer Notifications & Completion Alerts */}
      {notifications.length > 0 && (
        <div className="civic-card p-4 space-y-2.5 border-l-4 border-l-violet-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm flex items-center gap-2">
              <Bell className="w-4 h-4 text-violet-600" />
              {t('activityAlerts')} ({unreadCount})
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
            {notifications.slice(0, 6).map((n) => {
              const target = (data?.complaints || []).find((c) => c.complaintId === n.complaintCode);
              return (
                <div
                  key={n._id}
                  className={`p-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
                    n.isRead ? 'bg-slate-50 dark:bg-slate-800/50' : 'bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800'
                  }`}
                >
                  <div>
                    <div className="font-bold">{n.title}</div>
                    <div className="text-slate-600 dark:text-slate-300">{n.message}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {target?.status === 'Pending Verification' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompletionComplaint(target);
                          setCompletionNote('');
                          if (!n.isRead) markNotificationRead(n._id).catch(() => {});
                        }}
                        className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                      >
                        Check Activity &amp; Finish
                      </button>
                    )}
                    {target && target.status !== 'Pending Verification' && (
                      <button
                        type="button"
                        onClick={() => {
                          openInspectModal(target);
                          if (!n.isRead) markNotificationRead(n._id).catch(() => {});
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#00715e] text-white text-[11px] font-semibold"
                      >
                        Review Complaint
                      </button>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n._id).catch(() => {})}
                        className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-[11px] font-semibold"
                      >
                        Read
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Queue', val: data?.stats?.total || 0, icon: CheckCircle2, color: 'text-[var(--primary)]' },
          { label: 'Needs Approval', val: data?.stats?.submitted || 0, icon: Clock, color: 'text-amber-500' },
          { label: 'Approved / Ready', val: data?.stats?.approved || 0, icon: UserCheck, color: 'text-emerald-600' },
          { label: 'In Progress / Assigned', val: (data?.stats?.assigned || 0) + (data?.stats?.inProgress || 0), icon: Flag, color: 'text-indigo-500' },
          { label: 'Pending Verification', val: data?.stats?.pendingVerification || 0, icon: ScanSearch, color: 'text-violet-600' },
          { label: 'Resolved', val: data?.stats?.resolved || 0, icon: AlertTriangle, color: 'text-teal-600' },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="civic-card p-4 flex items-center gap-3">
              <Icon className={`w-6 h-6 ${k.color} shrink-0`} />
              <div>
                <div className="text-xl font-display font-bold">{loading ? '...' : k.val}</div>
                <div className="text-[11px] text-slate-500">{k.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Standalone AI Fake-Image Verification Scanner */}
      <div className="civic-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <ScanSearch className="w-4 h-4 text-[var(--primary)]" /> AI Fake-Image &amp; Duplicate Photo Forensics Scanner
            </h2>
            <p className="text-xs text-slate-500">
              Upload any suspicious complaint image to inspect AI generator tags (Midjourney, DALL-E, Stable Diffusion, Firefly), camera EXIF markers, and database photo reuse.
            </p>
          </div>
          <label className="px-4 py-2 rounded-xl bg-[#00715e] hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer">
            {scanning ? 'Scanning...' : 'Scan Image File'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleScanFile} className="hidden" />
          </label>
        </div>
        {scanResult && <ImageVerificationCard verification={scanResult} />}
      </div>

      {/* Complaints Management Table */}
      <div className="civic-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All Queue (${data?.complaints?.length || 0})` },
              { id: 'submitted', label: `Needs Approval (${data?.stats?.submitted || 0})` },
              { id: 'approved', label: `Approved (${data?.stats?.approved || 0})` },
              { id: 'pending_verification', label: `Pending Verification (${data?.stats?.pendingVerification || 0})` },
              { id: 'resolved', label: `Resolved (${data?.stats?.resolved || 0})` },
              { id: 'overdue', label: `Overdue (${data?.overdueComplaints?.length || 0})` },
              { id: 'rejected', label: `Rejected (${data?.stats?.rejected || 0})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setFilterTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  filterTab === t.id
                    ? 'bg-[#00715e] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="officer-cases w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-3">ID</th>
                <th className="py-2.5 pr-3">Issue &amp; Ward</th>
                <th className="py-2.5 pr-3">Image AI Check</th>
                <th className="py-2.5 pr-3">Priority</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Worker</th>
                <th className="py-2.5">Officer Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((c) => {
                const result = imageCheck(c.imageVerification);
                const imgStatus = result?.status;
                return (
                  <tr key={c._id}>
                    <td className="py-3 pr-3 font-mono font-bold text-[var(--primary)]">
                      <Link to={`/track/${c.complaintId}`} className="hover:underline">
                        {c.complaintId}
                      </Link>
                    </td>
                    <td className="py-3 pr-3 max-w-xs">
                      <div className="flex items-center gap-1.5">
                        {c.priority === 'Emergency' && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold animate-pulse shrink-0">
                            EMERGENCY
                          </span>
                        )}
                        <span className="font-semibold truncate">{c.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{c.wardName}, {c.city}</div>
                      {c.priorityAnalysis?.reasoning && (
                        <div className="text-[10px] text-slate-500 truncate" title={c.priorityAnalysis.reasoning}>
                          AI: {c.priorityAnalysis.reasoning}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3" data-label={t('photoCheck')}>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          !result ? 'bg-slate-100 text-slate-600' : imgStatus === 'Authentic'
                            ? 'bg-emerald-100 text-emerald-700'
                            : imgStatus === 'Needs Review'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {result ? imgStatus + ' (' + result.score + '%)' : t('noCheck')}
                      </span>
                      {c.imageVerification?.officerReviewStatus && c.imageVerification.officerReviewStatus !== 'Pending' && (
                        <div className="text-[10px] text-slate-500 mt-0.5">{c.imageVerification.officerReviewStatus}</div>
                      )}
                    </td>
                    <td className="py-3 pr-3" data-label={t('priority')}>
                      <select aria-label={t('priority') + ' ' + c.complaintId}
                        value={c.priority}
                        onChange={(e) => handleReviewStatus(c, c.status, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                      >
                        {['Low', 'Medium', 'High', 'Critical', 'Emergency'].map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3" data-label={t('caseStatus')}>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3" data-label={t('assignedWorker')}>
                      <div>{c.assignedWorkerId?.name || 'Unassigned'}</div>
                      {c.assignedWorkerId && c.latestAssignment?.status === 'Pending Acknowledgement' && (
                        <div className="text-[10px] text-amber-600 font-semibold">Awaiting Worker Ack</div>
                      )}
                      {c.requiredWorkerType && (
                        <div className="text-[10px] text-slate-500">{c.requiredWorkerType}</div>
                      )}
                    </td>
                    <td className="py-3 flex flex-wrap gap-1.5">
                      <button
                        onClick={() => openInspectModal(c)}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-200 flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> Inspect / Approve
                      </button>
                      {['Approved', 'Verified', 'Reopened', 'Assigned'].includes(c.status) && (
                        <button
                          onClick={() => openAssignModal(c)}
                          className="px-2 py-1 rounded-lg bg-emerald-50 text-teal-800 font-semibold hover:bg-emerald-100"
                        >
                          Assign Worker
                        </button>
                      )}
                      {c.status === 'Pending Verification' && (
                        <button
                          onClick={() => {
                            setCompletionComplaint(c);
                            setCompletionNote('');
                          }}
                          className="px-2 py-1 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700"
                        >
                          Review Completion
                        </button>
                      )}
                      <button
                        onClick={() => handleImageDecision(c, 'Approved Authentic')}
                        title="Verify Evidence Authentic"
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleImageDecision(c, 'Flagged Fake')}
                        title="Flag Evidence as Fake / AI-Generated"
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect, Verify or Reject Modal */}
      {inspectComplaint && (() => {
        const [cLng, cLat] = inspectComplaint.location?.coordinates || [];
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
            <div className="civic-card max-w-2xl w-full p-6 space-y-4 my-8">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-mono font-bold text-[var(--primary)]">{inspectComplaint.complaintId}</span>
                  <h3 className="font-display text-lg font-bold">{inspectComplaint.title}</h3>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                  {inspectComplaint.status}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <div><strong>Category:</strong> {inspectComplaint.category}</div>
                  <div>
                    <strong>Ward:</strong> {inspectComplaint.wardName || 'N/A'}
                    {inspectComplaint.wardId?.code ? ` (${inspectComplaint.wardId.code})` : ''} · {inspectComplaint.city}
                  </div>
                  <div><strong>Address:</strong> {inspectComplaint.address}</div>
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <strong>GPS:</strong>{' '}
                    {cLat != null && cLng != null ? `${Number(cLat).toFixed(5)}, ${Number(cLng).toFixed(5)}` : 'N/A'}
                  </div>
                  <div>
                    <strong>Description:</strong>
                    <p className="mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300">
                      {inspectComplaint.description}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {inspectComplaint.images?.[0]?.url && (
                    <ProtectedImage
                      src={inspectComplaint.images[0].url}
                      alt={inspectComplaint.category}
                      className="w-full h-40 object-cover rounded-xl bg-slate-950"
                    />
                  )}
                  {cLat != null && cLng != null && (
                    <ComplaintMap
                      complaints={[inspectComplaint]}
                      center={[cLat, cLng]}
                      zoom={15}
                      heightClass="h-36"
                      showClusters={false}
                    />
                  )}
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold">Required Worker Type (Verification)</label>
                  <select
                    value={requiredWorkerType}
                    onChange={(e) => setRequiredWorkerType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {(data?.workerTypes || ['General Field Technician']).map((wt) => (
                      <option key={wt} value={wt}>{wt}</option>
                    ))}
                  </select>
                  <label className="block text-xs font-semibold">Officer Note (Optional)</label>
                  <input
                    type="text"
                    value={verifyNote}
                    onChange={(e) => setVerifyNote(e.target.value)}
                    placeholder="Field inspection or verification note..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-rose-600">Rejection Reason (If rejecting)</label>
                  <select
                    value=""
                    onChange={(e) => e.target.value && setRejectionReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="">Choose common reason…</option>
                    {REJECTION_PRESETS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Enter specific reason for rejecting this complaint..."
                    className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyOrReject('reject')}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" /> Reject Complaint
                </button>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectComplaint(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyOrReject('approve', false)}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Approve Only
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyOrReject('approve', true)}
                    className="px-4 py-2 rounded-xl bg-[#00715e] hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Approve &amp; Assign Worker
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Verify Completion / Rework Modal */}
      {completionComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="civic-card max-w-2xl w-full p-6 space-y-4 my-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-mono font-bold text-violet-600">
                  COMPLETION EVIDENCE REVIEW • {completionComplaint.complaintId}
                </span>
                <h3 className="font-display text-lg font-bold">{completionComplaint.title}</h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-violet-100 text-violet-800 text-xs font-semibold">
                {completionComplaint.status}
              </span>
            </div>

            {completionComplaint.images?.[0]?.url && completionComplaint.resolutionImages?.length > 0 ? (
              <BeforeAfterSlider
                beforeImage={completionComplaint.images[0].url}
                afterImage={completionComplaint.resolutionImages[completionComplaint.resolutionImages.length - 1].url}
              />
            ) : completionComplaint.resolutionImages?.length > 0 ? (
              <ProtectedImage
                src={completionComplaint.resolutionImages[completionComplaint.resolutionImages.length - 1].url}
                alt="Completion proof"
                className="w-full max-h-72 object-contain rounded-xl bg-slate-950"
              />
            ) : null}

            <div className="text-xs space-y-1.5 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl">
              <div><strong>Worker:</strong> {completionComplaint.assignedWorkerId?.name || 'Field Worker'} ({completionComplaint.requiredWorkerType || completionComplaint.assignedWorkerId?.workerType || 'Worker'})</div>
              <div><strong>Worker Notes:</strong> {completionComplaint.resolutionNotes || 'No notes provided.'}</div>
              {completionComplaint.resolutionImages?.at(-1)?.geoTag && (
                <div>
                  <strong>Solved Photo Live GPS:</strong>{' '}
                  {Number(completionComplaint.resolutionImages.at(-1).geoTag.lat).toFixed(5)},{' '}
                  {Number(completionComplaint.resolutionImages.at(-1).geoTag.lng).toFixed(5)}
                  {completionComplaint.resolutionImages.at(-1).geoTag.accuracyMeters != null && ` (±${Math.round(completionComplaint.resolutionImages.at(-1).geoTag.accuracyMeters)}m)`}
                </div>
              )}
              {completionComplaint.resolutionVerification?.reason && (
                <div>
                  <strong>Automated Check ({completionComplaint.resolutionVerification.status}):</strong>{' '}
                  {completionComplaint.resolutionVerification.reason}
                </div>
              )}
            </div>

            {completionComplaint.statusHistory?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Activity Log ({completionComplaint.statusHistory.length})</div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {completionComplaint.statusHistory.map((h, i) => (
                    <div key={h._id || i} className="text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                      <div className="flex justify-between gap-2">
                        <strong>{h.toStatus} {h.changedByName ? `· ${h.changedByName} (${h.changedByRole})` : ''}</strong>
                        <span className="text-slate-500">{h.createdAt ? new Date(h.createdAt).toLocaleString() : ''}</span>
                      </div>
                      {h.note && <div className="text-slate-600 dark:text-slate-300 mt-0.5">{h.note}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                Officer Verification Note / Rework Reason (Required if sending back for rework)
              </label>
              <textarea
                rows={3}
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder="Confirm repair quality or describe what needs rework..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerifyCompletion('rework')}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                Send Back for Rework
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompletionComplaint(null);
                    setCompletionNote('');
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyCompletion('resolve')}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Finish Complaint (Mark Resolved)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign Worker Modal */}
      {selectedComplaint && (() => {
        const compWardId = selectedComplaint.wardId?._id || selectedComplaint.wardId;
        const allWorkers = data?.workers || [];
        const wardWorkers = compWardId
          ? allWorkers.filter((w) => String(w.wardId?._id || w.wardId) === String(compWardId))
          : allWorkers;
        const otherWorkers = compWardId
          ? allWorkers.filter((w) => String(w.wardId?._id || w.wardId) !== String(compWardId))
          : [];
        const selectedWorkerObj = allWorkers.find((w) => w._id === workerId);
        const isDifferentWard = Boolean(
          compWardId &&
            selectedWorkerObj?.wardId &&
            String(selectedWorkerObj.wardId?._id || selectedWorkerObj.wardId) !== String(compWardId)
        );
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <form onSubmit={handleAssignWorker} className="civic-card max-w-md w-full p-6 space-y-4">
              <h3 className="font-display text-lg font-bold">Assign Field Worker • {selectedComplaint.complaintId}</h3>
              <p className="text-xs text-slate-500">
                {selectedComplaint.title} · {selectedComplaint.wardName || 'Ward N/A'}
                {selectedComplaint.wardId?.code ? ` (${selectedComplaint.wardId.code})` : ''}
              </p>

              <div>
                <label className="block text-xs font-semibold mb-1">Required Worker Type</label>
                <select
                  value={requiredWorkerType}
                  onChange={(e) => setRequiredWorkerType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {(data?.workerTypes || ['General Field Technician']).map((wt) => (
                    <option key={wt} value={wt}>{wt}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Available Field Worker</label>
                <select
                  value={workerId}
                  onChange={(e) => setWorkerId(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {wardWorkers.length > 0 && (
                    <optgroup label={compWardId ? 'Available in Complaint Ward' : 'Available Field Workers'}>
                      {[...wardWorkers]
                        .sort((a, b) => (b.workerType === requiredWorkerType ? 1 : 0) - (a.workerType === requiredWorkerType ? 1 : 0))
                        .map((w) => (
                          <option key={w._id} value={w._id}>
                            {w.name} — {w.workerType || 'General Field Technician'} ({w.wardId?.name || w.city || 'Ward N/A'}) · Active: {w.activeTaskCount ?? 0}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {otherWorkers.length > 0 && (
                    <optgroup label="Other Wards (Requires Override if Ward-Assigned)">
                      {[...otherWorkers]
                        .sort((a, b) => (b.workerType === requiredWorkerType ? 1 : 0) - (a.workerType === requiredWorkerType ? 1 : 0))
                        .map((w) => (
                          <option key={w._id} value={w._id}>
                            {w.name} — {w.workerType || 'General Field Technician'} ({w.wardId?.name || w.city || 'Unassigned Ward'}) · Active: {w.activeTaskCount ?? 0}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {isDifferentWard && (
                <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-xl">
                  <input
                    type="checkbox"
                    checked={allowCrossWard}
                    onChange={(e) => setAllowCrossWard(e.target.checked)}
                  />
                  <span>Worker is assigned to a different ward. Allow cross-ward assignment.</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Set Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {['Low', 'Medium', 'High', 'Critical', 'Emergency'].map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Field Instructions</label>
                <textarea
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Safety guidelines, materials needed, or deadline notes..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedComplaint(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || (isDifferentWard && !allowCrossWard)}
                  className="px-5 py-2 rounded-xl bg-[#00715e] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busy ? 'Assigning...' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Ward Stats & Worker Performance */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="civic-card p-6 space-y-3">
          <h3 className="font-display text-lg font-bold">Ward-wise Complaint Distribution</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.wardStats || []}>
                <XAxis dataKey="ward" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total" name="Total" fill="#00715e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="resolved" name="Resolved" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="civic-card p-6 space-y-3">
          <h3 className="font-display text-lg font-bold">Worker Performance Report</h3>
          <div className="space-y-2.5">
            {(data?.workerPerformance || []).map((wp) => (
              <div key={wp.workerId} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold">{wp.name}</div>
                  <div className="text-slate-500">{wp.city}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-teal-800 font-semibold">
                    Active: {wp.activeCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold">
                    Completed: {wp.completedCount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

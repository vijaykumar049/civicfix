import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Building2,
  MapPin,
  Shield,
  Download,
  FileText,
  Zap,
  Plus,
  Activity,
  ScanSearch,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Bell,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import api, { extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import ImageVerificationCard, { imageCheck } from '../components/ImageVerificationCard';
import AccountabilityDashboardView from '../components/AccountabilityDashboardView';

export default function AdminDashboard() {
  const { revision, addToast, notifications, unreadCount, markAllRead, fetchNotifications } = useAuth();
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('overview'); // overview | complaints | notices | accountability | users | verification | org | settings | audit
  const [complaintStatusFilter, setComplaintStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all'); // all | citizen | officer | worker | admin
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'worker',
    city: 'Vijayawada',
    departmentId: '',
    wardId: '',
    workerType: 'General Field Technician',
  });
  const [newDept, setNewDept] = useState({ code: '', name: '', slaHours: 48 });
  const [newWard, setNewWard] = useState({ code: '', name: '', city: 'Vijayawada', district: 'NTR' });
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetTempPw, setResetTempPw] = useState('');
  const [showNewPw, setShowNewPw] = useState(true);

  const generateTempPassword = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  };

  const loadData = async () => {
    try {
      const res = await api.get('/admin/overview');
      setData(res.data);
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const handleEscalate = async () => {
    try {
      const res = await api.post('/admin/escalate-overdue');
      addToast(`Escalated ${res.data.escalatedCount} overdue complaint(s).`, 'success');
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/users', { ...newUser, temporaryPassword: newUser.password });
      addToast(
        res.data?.user?.mustChangePassword
          ? `Authorized ${newUser.role} account created! Share the temporary password; password change is required on first login.`
          : `Authorized ${newUser.role} account created!`,
        'success'
      );
      setNewUser({
        name: '',
        email: '',
        password: '',
        role: 'worker',
        city: 'Vijayawada',
        departmentId: '',
        wardId: '',
        workerType: 'General Field Technician',
      });
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.post(`/admin/users/${resetTarget._id}/reset-password`, { temporaryPassword: resetTempPw });
      addToast(`Temporary password reset for ${resetTarget.email}. Password change required on next login.`, 'success');
      setResetTarget(null);
      setResetTempPw('');
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleUserStatus = async (u) => {
    try {
      await api.patch(`/admin/users/${u._id}`, { isActive: !u.isActive });
      addToast(`Updated ${u.email}`, 'success');
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const changeUserRole = async (u, nextRole) => {
    try {
      await api.patch(`/admin/users/${u._id}`, { role: nextRole });
      addToast(`Updated ${u.email} role to ${nextRole}`, 'success');
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteUser = async (u) => {
    try {
      await api.delete(`/admin/users/${u._id}`);
      addToast(`Removed user ${u.email}`, 'info');
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleAdminImageDecision = async (c, decision) => {
    try {
      await api.patch(`/admin/complaints/${c._id}/verify-authenticity`, {
        decision,
        note: `Reviewed in Admin Governance console (${decision}).`,
      });
      addToast(`${c.complaintId}: ${decision}`, decision === 'Flagged Fake' ? 'error' : 'success');
      await loadData();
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

  const handleCreateDept = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/departments', newDept);
      addToast('Department created.', 'success');
      setNewDept({ code: '', name: '', slaHours: 48 });
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCreateWard = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/wards', newWard);
      addToast('Ward created.', 'success');
      setNewWard({ code: '', name: '', city: 'Vijayawada', district: 'NTR' });
      await loadData();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const downloadExport = async (type) => {
    try {
      const res = await api.get(`/admin/export/${type}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `civicfix-report.${type}`;
      a.click();
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    }
  };

  const k = data?.kpis || {};
  const filteredUsers = (data?.users || []).filter((u) => (roleFilter === 'all' ? true : u.role === roleFilter));

  return (
    <div className="staff-workspace max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="workspace-title flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">
            {t('adminOnlyBadge')}
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{t('adminTitle')}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/verification-queue"
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            {t('portalVerification')} ({k.manualReviewPending || 0})
          </Link>
          <button
            onClick={handleEscalate}
            className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Zap className="w-4 h-4" /> {t('runOverdue')}
          </button>
          <button
            onClick={() => downloadExport('csv')}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> {t('csvExport')}
          </button>
          <button
            onClick={() => downloadExport('pdf')}
            className="px-3.5 py-2 rounded-xl bg-[#00715e] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" /> {t('pdfExport')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: 'Total Complaints', val: k.totalComplaints || 0 },
          { label: 'Submitted', val: k.submittedComplaints || 0 },
          { label: 'Approved', val: k.approvedComplaints || 0 },
          { label: 'Assigned', val: k.assignedComplaints || 0 },
          { label: 'In Progress', val: k.inProgressComplaints || 0 },
          { label: 'Pending Verification', val: k.pendingVerificationComplaints || 0 },
          { label: 'Resolved', val: k.resolvedComplaints || 0 },
          { label: 'Rejected', val: k.rejectedComplaints || 0 },
        ].map((item) => (
          <div key={item.label} className="civic-card p-4">
            <div className="text-xl font-display font-bold">{item.val}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t(item.label)}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'overview', label: t('analytics'), icon: Activity },
          { id: 'complaints', label: `All Complaints (${k.totalComplaints || 0})`, icon: FileText },
          { id: 'notices', label: `${t('adminActivityNotices')} (${unreadCount})`, icon: Bell },
          { id: 'accountability', label: t('metrics'), icon: ShieldCheck },
          { id: 'users', label: t('accounts'), icon: Users },
          { id: 'verification', label: t('oversight'), icon: ScanSearch },
          { id: 'org', label: t('wards'), icon: Building2 },
          { id: 'settings', label: t('settings'), icon: Shield },
          { id: 'audit', label: t('audit'), icon: MapPin },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                tab === item.id
                  ? 'bg-[#00715e] text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t(item.label)}
            </button>
          );
        })}
      </div>

      {/* Tab: Live All Complaints Monitor */}
      {tab === 'complaints' && (() => {
        const allItems = data?.allComplaints || [];
        const visibleComplaints = complaintStatusFilter === 'all'
          ? allItems
          : complaintStatusFilter === 'Resolved'
          ? allItems.filter((c) => ['Resolved', 'Citizen Verified'].includes(c.status))
          : allItems.filter((c) => c.status === complaintStatusFilter);
        return (
          <div className="civic-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-lg">Live Complaint Monitor ({visibleComplaints.length})</h3>
              <div className="flex flex-wrap gap-1.5">
                {['all', 'Submitted', 'Approved', 'Assigned', 'In Progress', 'Pending Verification', 'Resolved', 'Reopened', 'Rejected'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setComplaintStatusFilter(st)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                      complaintStatusFilter === st
                        ? 'bg-[#00715e] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st === 'all' ? 'All' : st}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Citizen &amp; Issue</th>
                    <th className="py-2 pr-3">Category &amp; Ward</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Assigned Worker</th>
                    <th className="py-2">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleComplaints.map((c) => (
                    <tr key={c._id}>
                      <td className="py-2.5 pr-3 font-mono font-bold text-[var(--primary)]">
                        <Link to={`/track/${c.complaintId}`} className="hover:underline">
                          {c.complaintId}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-3 max-w-xs">
                        <div className="font-semibold truncate">{c.title}</div>
                        <div className="text-[11px] text-slate-500">{c.citizenId?.name || 'Citizen'}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div>{c.category}</div>
                        <div className="text-[11px] text-slate-500">{c.wardName || c.wardId?.name || '-'} · {c.city}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                          {c.status}
                        </span>
                        {c.officerVerification?.rejectionReason && (
                          <div className="text-[10px] text-rose-600 mt-0.5">{c.officerVerification.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div>{c.assignedWorkerId?.name || 'Unassigned'}</div>
                        {(c.requiredWorkerType || c.assignedWorkerId?.workerType) && (
                          <div className="text-[10px] text-slate-500">{c.requiredWorkerType || c.assignedWorkerId?.workerType}</div>
                        )}
                      </td>
                      <td className="py-2.5 text-slate-500">{new Date(c.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Tab: Accountability Dashboard */}
      {tab === 'accountability' && (
        <AccountabilityDashboardView mode="admin" onToast={addToast} />
      )}

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 civic-card p-6 space-y-3">
            <h3 className="font-display text-lg font-bold">Department Resolution Performance</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.deptPerformance || []}>
                  <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Total" fill="#00715e" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="resolved" name="Resolved" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 civic-card p-6 space-y-3">
            <h3 className="font-display text-lg font-bold">Recurring Infrastructure Hotspots</h3>
            <div className="space-y-2.5">
              {(data?.recurringHotspots || []).map((h) => (
                <div key={h.ward} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold">{h.ward}</div>
                    <div className="text-slate-500">Top Category: {h.topCategory}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold">{h.count} issues</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}


      {/* Tab 2: Manage All 4 Account Categories */}
      {tab === 'users' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateUser} className="lg:col-span-4 civic-card p-5 space-y-3 h-fit">
            <h3 className="font-display font-bold text-base flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[var(--primary)]" /> Provision Account by Category
            </h3>
            <p className="text-[11px] text-slate-500">
              Only Administrators can create Municipal Officer and Field Worker accounts. Staff must change their temporary password on first login.
            </p>
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="flex gap-1.5">
              <input
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Temporary Password (8+ chars)"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  setShowNewPw(true);
                  setNewUser({ ...newUser, password: generateTempPassword() });
                }}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                title="Generate temporary password"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Gen
              </button>
            </div>
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="officer">Municipal Officer</option>
              <option value="worker">Field Worker</option>
              <option value="citizen">Citizen</option>
            </select>
            <select
              value={newUser.city}
              onChange={(e) => setNewUser({ ...newUser, city: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option>Vijayawada</option>
              <option>Guntur</option>
              <option>Ongole</option>
              <option>Tirupati</option>
              <option>Visakhapatnam</option>
            </select>
            <select
              value={newUser.departmentId}
              onChange={(e) => setNewUser({ ...newUser, departmentId: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="">Select Department (for Worker)</option>
              {(data?.departments || []).map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
            {newUser.role === 'worker' && (
              <>
                <select
                  value={newUser.wardId}
                  onChange={(e) => setNewUser({ ...newUser, wardId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">Select Assigned Ward</option>
                  {(data?.wards || []).map((w) => (
                    <option key={w._id} value={w._id}>{w.city} — {w.name} ({w.code})</option>
                  ))}
                </select>
                <select
                  value={newUser.workerType}
                  onChange={(e) => setNewUser({ ...newUser, workerType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {[
                    'Road & Civil Crew',
                    'Electrician',
                    'Sanitation Crew',
                    'Plumber / Water Technician',
                    'Drainage Crew',
                    'Emergency Response Team',
                    'General Field Technician',
                  ].map((wt) => (
                    <option key={wt} value={wt}>{wt}</option>
                  ))}
                </select>
              </>
            )}
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#00715e] text-white text-xs font-semibold">
              Create Authorized Account
            </button>
          </form>

          <div className="lg:col-span-8 civic-card p-5 space-y-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base">Accounts Directory ({filteredUsers.length})</h3>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'citizen', label: `Citizens (${k.totalCitizens || 0})` },
                  { id: 'officer', label: `Officers (${k.totalOfficers || 0})` },
                  { id: 'worker', label: `Workers (${k.totalWorkers || 0})` },
                  { id: 'admin', label: `Admins (${k.totalAdmins || 0})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setRoleFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                      roleFilter === f.id
                        ? 'bg-[#00715e] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Name &amp; Email</th>
                  <th className="py-2 pr-3">Category / Role</th>
                  <th className="py-2 pr-3">City / Dept</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u._id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium flex items-center gap-1.5 flex-wrap">
                        <span>{u.name}</span>
                        {u.mustChangePassword && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            Temp password
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={u.role}
                        disabled={u.role === 'admin'}
                        onChange={(e) => changeUserRole(u, e.target.value)}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold capitalize disabled:opacity-70"
                      >
                        <option value="citizen">Citizen</option>
                        <option value="officer">Officer</option>
                        <option value="worker">Worker</option>
                        {u.role === 'admin' && <option value="admin">Admin (Primary)</option>}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div>{u.city}</div>
                      <div className="text-[11px] text-slate-500">{u.departmentId?.code || '-'}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        disabled={u.role === 'admin'} onClick={() => toggleUserStatus(u)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          u.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-1">
                        <button
                          disabled={u.role === 'admin'}
                          onClick={() => {
                            setResetTarget(u);
                            setResetTempPw(generateTempPassword());
                          }}
                          title="Reset temporary password"
                          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 disabled:opacity-40"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          disabled={u.role === 'admin'} onClick={() => deleteUser(u)}
                          title="Remove account"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {/* Tab 3: AI Fake-Image & Verification Oversight */}
      {tab === 'verification' && (
        <div className="space-y-6">
          <div className="civic-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base flex items-center gap-2">
                  <ScanSearch className="w-4 h-4 text-[var(--primary)]" /> Test AI Fake / AI-Generated Image Detection
                </h3>
                <p className="text-xs text-slate-500">
                  Checks JPEG/PNG/WebP metadata for AI generators (Midjourney, DALL-E, Stable Diffusion, Firefly), camera EXIF signatures, and SHA-256 photo reuse.
                </p>
              </div>
              <label className="px-4 py-2 rounded-xl bg-[#00715e] hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer">
                {scanning ? 'Analyzing...' : 'Upload Test Photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleScanFile} className="hidden" />
              </label>
            </div>
            {scanResult && <ImageVerificationCard verification={scanResult} />}
          </div>

          <div className="civic-card p-6 space-y-4">
            <h3 className="font-display font-bold text-lg">
              Complaint Evidence Verification Queue ({data?.allComplaints?.length || 0})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Complaint ID</th>
                    <th className="py-2 pr-3">Title</th>
                    <th className="py-2 pr-3">AI Authenticity</th>
                    <th className="py-2 pr-3">Review Status</th>
                    <th className="py-2">Admin Override</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data?.allComplaints || []).map((c) => {
                    const result = imageCheck(c.imageVerification);
                    const status = result?.status;
                    return (
                      <tr key={c._id}>
                        <td className="py-2.5 pr-3 font-mono font-bold text-[var(--primary)]">
                          <Link to={`/track/${c.complaintId}`} className="hover:underline">
                            {c.complaintId}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3 max-w-xs truncate">{c.title}</td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              !result ? 'bg-slate-100 text-slate-600' : status === 'Authentic'
                                ? 'bg-emerald-100 text-emerald-700'
                                : status === 'Needs Review'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {result ? status + ' (' + result.score + '%)' : t('noCheck')}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">{c.imageVerification?.officerReviewStatus || 'Pending'}</td>
                        <td className="py-2.5 flex gap-1.5">
                          <button
                            onClick={() => handleAdminImageDecision(c, 'Approved Authentic')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-1"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" /> Authentic
                          </button>
                          <button
                            onClick={() => handleAdminImageDecision(c, 'Flagged Fake')}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold flex items-center gap-1"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" /> Flag Fake
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}


      {/* Tab 4: Departments & Wards */}
      {tab === 'org' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="civic-card p-5 space-y-4">
            <h3 className="font-display font-bold text-base">Municipal Departments ({data?.departments?.length || 0})</h3>
            <form onSubmit={handleCreateDept} className="grid grid-cols-3 gap-2">
              <input
                placeholder="Code (e.g. TRAFFIC)"
                required
                value={newDept.code}
                onChange={(e) => setNewDept({ ...newDept, code: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                placeholder="Department Name"
                required
                value={newDept.name}
                onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                className="col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button type="submit" className="col-span-3 py-2 rounded-xl bg-[#00715e] text-white text-xs font-semibold">
                Add Department
              </button>
            </form>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(data?.departments || []).map((d) => (
                <div key={d._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs flex justify-between">
                  <div>
                    <strong>{d.code}</strong> — {d.name}
                  </div>
                  <span className="text-slate-500">SLA: {d.slaHours}h</span>
                </div>
              ))}
            </div>
          </div>

          <div className="civic-card p-5 space-y-4">
            <h3 className="font-display font-bold text-base">Wards &amp; Jurisdictions ({data?.wards?.length || 0})</h3>
            <form onSubmit={handleCreateWard} className="grid grid-cols-2 gap-2">
              <input
                placeholder="Ward Code (VJA-W20)"
                required
                value={newWard.code}
                onChange={(e) => setNewWard({ ...newWard, code: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                placeholder="Ward Name"
                required
                value={newWard.name}
                onChange={(e) => setNewWard({ ...newWard, name: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                placeholder="City"
                required
                value={newWard.city}
                onChange={(e) => setNewWard({ ...newWard, city: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                placeholder="District"
                required
                value={newWard.district}
                onChange={(e) => setNewWard({ ...newWard, district: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button type="submit" className="col-span-2 py-2 rounded-xl bg-[#10B981] text-white text-xs font-semibold">
                Add Ward
              </button>
            </form>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(data?.wards || []).map((w) => (
                <div key={w._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs flex justify-between">
                  <span><strong>{w.code}</strong> — {w.name}</span>
                  <span className="text-slate-500">{w.city}, {w.district}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}


      {/* Tab 5: System Settings */}
      {tab === 'settings' && data?.accountServices && <section className="civic-card p-6 space-y-4">
        <div className="row"><h2 className="section-title">{t('serviceSettings')}</h2>
          <button className="link" onClick={() => loadData()}><RefreshCw size={16}/>{t('refresh')}</button>
        </div>
        {['google','email'].map(service => <div className="row" key={service}>
          <strong>{t(service === 'google' ? 'googleSignIn' : 'mailPurpose')}</strong>
          <span className={'chip ' + (data.accountServices[service] ? 'done' : 'pending')}>
            {t(data.accountServices[service] ? 'configured' : 'notConfigured')}
          </span>
        </div>)}
        {!data.accountServices.email && <p className="notice warning">{t('mailNeeded')}</p>}
        <p className="muted text-xs">{t('serviceCheckNote')}</p>
      </section>}
      {tab === 'settings' && (
        <div className="civic-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-lg">Configurable System Policies &amp; SLA Matrix</h3>
              <p className="text-xs text-slate-500">
                Edit SLA hours per category/priority or validation thresholds in JSON and save directly to MongoDB.
              </p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            {(data?.settings || []).map((s) => (
              <div key={s._id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-mono font-bold text-[var(--primary)]">{s.key}</div>
                  <button
                    type="button"
                    onClick={async () => {
                      const el = document.getElementById(`setting-json-${s.key}`);
                      if (!el) return;
                      try {
                        const parsed = JSON.parse(el.value);
                        await api.put(`/admin/settings/${s.key}`, { value: parsed });
                        addToast(`Saved ${s.key} settings.`, 'success');
                        await loadData();
                      } catch (err) {
                        addToast(err?.response?.data?.error || 'Invalid JSON format.', 'error');
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-[#00715e] text-white text-[11px] font-semibold"
                  >
                    Save
                  </button>
                </div>
                <div className="text-slate-500">{s.description}</div>
                <textarea
                  id={`setting-json-${s.key}`}
                  rows={6}
                  defaultValue={JSON.stringify(s.value, null, 2)}
                  className="w-full p-2.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] border border-slate-700"
                />
              </div>
            ))}
          </div>
        </div>
      )}


      {/* Tab: Live Activity Notices */}
      {tab === 'notices' && (
        <div className="civic-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-lg flex items-center gap-2">
                <Bell className="w-5 h-5 text-[var(--primary)]" /> {t('adminActivityNotices')}
              </h3>
              <p className="text-xs text-slate-500">
                All platform activities (registrations, logins, submissions, reviews, assignments, verifications, votes, and escalations) are automatically sent here in real time.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={fetchNotifications}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Refresh
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="px-3 py-1.5 rounded-xl bg-[#00715e] text-white text-xs font-semibold"
                >
                  {t('markAllRead')}
                </button>
              )}
            </div>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{t('noNotifications')}</p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {notifications.map((n) => (
                <div
                  key={n._id}
                  className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    n.isRead
                      ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
                      : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
                  }`}
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 6: Audit Logs */}
      {tab === 'audit' && (
        <div className="civic-card p-6 space-y-3 overflow-x-auto">
          <h3 className="font-display font-bold text-lg">Security &amp; Governance Audit Trail</h3>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Resource</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.auditLogs || []).map((log) => (
                <tr key={log._id}>
                  <td className="py-2 pr-3 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3">{log.actorEmail} ({log.actorRole})</td>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--primary)]">{log.action}</td>
                  <td className="py-2 pr-3">{log.resourceType} {log.resourceId}</td>
                  <td className="py-2 text-slate-500">{JSON.stringify(log.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleResetPassword} className="civic-card max-w-md w-full p-6 space-y-4">
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600" /> Reset Password · {resetTarget.name}
            </h3>
            <p className="text-xs text-slate-500">
              Set a new temporary password for <strong>{resetTarget.email}</strong>. Active sessions will be signed out and the user will be required to change this password on next login.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={8}
                value={resetTempPw}
                onChange={(e) => setResetTempPw(e.target.value)}
                placeholder="Temporary Password (8+ chars)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setResetTempPw(generateTempPassword())}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Gen
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setResetTempPw('');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#006856] text-white text-xs font-semibold">
                Set Temporary Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

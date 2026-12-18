import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Download,
  FileText,
  Filter,
  ShieldCheck,
  Award,
  Flame,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import ComplaintMap from './ComplaintMap';

export default function AccountabilityDashboardView({ mode = 'public', onToast }) {
  const basePath = mode === 'admin' ? '/admin/accountability' : '/public/accountability';
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    area: 'all',
    departmentId: 'all',
    category: 'all',
  });

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      if (filters.area !== 'all') params.area = filters.area;
      if (filters.departmentId !== 'all') params.departmentId = filters.departmentId;
      if (filters.category !== 'all') params.category = filters.category;

      const { data } = await api.get(basePath, { params });
      setMetrics(data);
    } catch (err) {
      onToast?.(extractErrorMessage(err, 'Failed to load accountability metrics.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [basePath, filters, onToast]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const handleExport = async (type) => {
    try {
      const params = {};
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      if (filters.area !== 'all') params.area = filters.area;
      if (filters.departmentId !== 'all') params.departmentId = filters.departmentId;
      if (filters.category !== 'all') params.category = filters.category;

      const res = await api.get(`${basePath}/export/${type}`, {
        params,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `civicfix-${mode}-accountability.${type}`;
      a.click();
    } catch (err) {
      onToast?.(extractErrorMessage(err, `Failed to export ${type.toUpperCase()}.`), 'error');
    }
  };

  const k = metrics?.kpis || {};
  const opts = metrics?.filterOptions || { areas: [], departments: [], categories: [] };

  return (
    <div className="space-y-6">
      {/* Privacy & Export Header */}
      <div className="civic-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#10B981]">
              <ShieldCheck className="w-4 h-4" />
              {mode === 'public'
                ? 'Public Privacy Mode: Citizen personal data is hidden'
                : 'Administrator Governance View'}
            </div>
            <h2 className="font-display text-xl font-bold mt-0.5">
              Government Accountability &amp; SLA Performance
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="px-3.5 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" /> Export PDF
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">From Date</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">To Date</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Area / City</label>
            <select
              value={filters.area}
              onChange={(e) => setFilters((f) => ({ ...f, area: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">All Areas</option>
              {opts.areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Department</label>
            <select
              value={filters.departmentId}
              onChange={(e) => setFilters((f) => ({ ...f, departmentId: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">All Departments</option>
              {opts.departments.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1">Category</label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">All Categories</option>
              {opts.categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() =>
                setFilters({ startDate: '', endDate: '', area: 'all', departmentId: 'all', category: 'all' })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Filter className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Complaints', val: k.totalComplaints ?? 0, icon: Building2, color: 'text-[#2563EB]' },
          { label: 'Resolved', val: k.resolvedComplaints ?? 0, icon: CheckCircle2, color: 'text-[#10B981]' },
          { label: 'Pending Open', val: k.pendingComplaints ?? 0, icon: Clock, color: 'text-amber-500' },
          { label: 'Escalated', val: k.escalatedComplaints ?? 0, icon: AlertTriangle, color: 'text-rose-600' },
          { label: 'SLA Compliance', val: `${k.slaCompliancePct ?? 100}%`, icon: ShieldCheck, color: 'text-[#10B981]' },
          { label: 'Avg Resolution Time', val: `${k.avgResolutionHours ?? 0}h`, icon: Clock, color: 'text-indigo-600' },
          {
            label: 'Emergency Response',
            val: k.emergencyAvgResponseHours !== null && k.emergencyAvgResponseHours !== undefined ? `${k.emergencyAvgResponseHours}h` : `${k.emergencyCount ?? 0} active`,
            icon: AlertTriangle,
            color: 'text-rose-600',
          },
          { label: 'Fake Flag Rate', val: `${k.fakeRatePct ?? 0}%`, icon: ShieldCheck, color: 'text-amber-600' },
          { label: 'Duplicate Rate', val: `${k.duplicateRatePct ?? 0}%`, icon: Filter, color: 'text-slate-600' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="civic-card p-4 flex items-center gap-3">
              <Icon className={`w-5 h-5 ${item.color} shrink-0`} />
              <div>
                <div className="text-lg font-display font-bold">{loading ? '...' : item.val}</div>
                <div className="text-[11px] text-slate-500">{item.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Heatmap & Department Performance Chart */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 civic-card p-5 space-y-3">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-500" />
            Complaint Density Heatmap ({metrics?.heatmapPoints?.length || 0} points)
          </h3>
          <ComplaintMap
            complaints={metrics?.heatmapPoints || []}
            center={[16.5062, 80.648]}
            zoom={7}
            heightClass="h-[310px]"
            showHeatmap={true}
            showClusters={false}
          />
        </div>

        <div className="lg:col-span-6 civic-card p-5 space-y-3">
          <h3 className="font-display font-bold text-base">Department-Wise Performance</h3>
          <div className="h-[310px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.departmentPerformance || []}>
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="resolved" name="Resolved" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="escalated" name="Escalated" fill="#E11D48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Department & Officer Tables */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="civic-card p-5 space-y-3 overflow-x-auto">
          <h3 className="font-display font-bold text-base">Department SLA Breakdown</h3>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-2">Department</th>
                <th className="py-2 pr-2">Total</th>
                <th className="py-2 pr-2">Resolved</th>
                <th className="py-2 pr-2">SLA %</th>
                <th className="py-2">Avg Hrs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(metrics?.departmentPerformance || []).map((d) => (
                <tr key={d.departmentId}>
                  <td className="py-2 pr-2 font-semibold">{d.name}</td>
                  <td className="py-2 pr-2">{d.total}</td>
                  <td className="py-2 pr-2 text-[#10B981] font-semibold">{d.resolved}</td>
                  <td className="py-2 pr-2">{d.slaCompliancePct}%</td>
                  <td className="py-2">{d.avgResolutionHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="civic-card p-5 space-y-3 overflow-x-auto">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" /> Officer Accountability Rankings
          </h3>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-2">Rank</th>
                <th className="py-2 pr-2">Officer</th>
                <th className="py-2 pr-2">Department</th>
                <th className="py-2 pr-2">Resolved</th>
                <th className="py-2">SLA %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(metrics?.officerRankings || []).map((o) => (
                <tr key={o.officerId}>
                  <td className="py-2 pr-2 font-mono font-bold text-[#2563EB]">#{o.rank}</td>
                  <td className="py-2 pr-2 font-semibold">{o.name}</td>
                  <td className="py-2 pr-2 text-slate-500">{o.departmentName}</td>
                  <td className="py-2 pr-2">
                    {o.resolvedCount}/{o.assignedCount}
                  </td>
                  <td className="py-2">{o.slaCompliancePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ward-Wise Performance */}
      <div className="civic-card p-5 space-y-3 overflow-x-auto">
        <h3 className="font-display font-bold text-base">Ward-Wise Accountability Performance</h3>
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2 pr-3">Ward</th>
              <th className="py-2 pr-3">City</th>
              <th className="py-2 pr-3">Total</th>
              <th className="py-2 pr-3">Resolved</th>
              <th className="py-2 pr-3">Pending</th>
              <th className="py-2 pr-3">Escalated</th>
              <th className="py-2">SLA Compliance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(metrics?.wardPerformance || []).map((w, idx) => (
              <tr key={`${w.wardName}-${idx}`}>
                <td className="py-2 pr-3 font-semibold">{w.wardName}</td>
                <td className="py-2 pr-3 text-slate-500">{w.city}</td>
                <td className="py-2 pr-3">{w.total}</td>
                <td className="py-2 pr-3 text-[#10B981] font-semibold">{w.resolved}</td>
                <td className="py-2 pr-3">{w.pending}</td>
                <td className="py-2 pr-3 text-rose-600">{w.escalated}</td>
                <td className="py-2 font-semibold">{w.slaCompliancePct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

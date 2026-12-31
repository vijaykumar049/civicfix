import React, { useEffect, useMemo, useState } from 'react';
import { OutcomeChart } from './PerformanceCharts';
import { useLanguage } from '../context/LanguageContext';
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
  const { t } = useLanguage();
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

  // A filter change supersedes any slower response for the previous selection.
  const params = useMemo(() => Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value && value !== 'all')
  ), [filters]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.get(basePath, { params, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setMetrics(data); })
      .catch(err => {
        if (!controller.signal.aborted) {
          setMetrics(null);
          onToast?.(extractErrorMessage(err, 'Failed to load accountability metrics.'), 'error');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [basePath, params, onToast]);

  const handleExport = async (type) => {
    try {
      const res = await api.get(`${basePath}/export/${type}`, {
        params,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `civicfix-${mode}-accountability.${type}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onToast?.(extractErrorMessage(err, `Failed to export ${type.toUpperCase()}.`), 'error');
    }
  };

  const k = metrics?.kpis || {};
  const opts = metrics?.filterOptions || { areas: [], departments: [], categories: [] };

  return (
    <div className="space-y-6 accountability">
      {/* Privacy & Export Header */}
      <div className="civic-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--primary)]">
              <ShieldCheck className="w-4 h-4" />
              {mode === 'public'
                ? t('privacySummary')
                : t('portalAdmin')}
            </div>
            <h2 className="font-display text-xl font-bold mt-0.5">
              {t('servicePerformance')}
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> {t('csvExport')}
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="px-3.5 py-2 rounded-xl bg-[#00715e] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" /> {t('pdfExport')}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="insight-filters grid gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1" htmlFor="filter-startDate">{t('fromDate')}</label>
            <input
              type="date"
              max={filters.endDate || undefined}
              id="filter-startDate"
              value={filters.startDate}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1" htmlFor="filter-endDate">{t('toDate')}</label>
            <input
              type="date"
              min={filters.startDate || undefined}
              id="filter-endDate"
              value={filters.endDate}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1" htmlFor="filter-area">{t('areaLabel')}</label>
            <select
              id="filter-area"
              value={filters.area}
              onChange={(e) => setFilters((f) => ({ ...f, area: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">{t('all')}</option>
              {opts.areas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1" htmlFor="filter-departmentId">{t('deptLabel')}</label>
            <select
              id="filter-departmentId"
              value={filters.departmentId}
              onChange={(e) => setFilters((f) => ({ ...f, departmentId: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">{t('all')}</option>
              {opts.departments.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 mb-1" htmlFor="filter-category">{t('category')}</label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">{t('all')}</option>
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
              <Filter className="w-3.5 h-3.5" /> {t('clearFilters')}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="insight-metrics grid gap-3">
        {[
          { label: 'Total Complaints', val: k.totalComplaints ?? 0, icon: Building2, color: 'text-[#2563EB]' },
          { label: 'Resolved', val: k.resolvedComplaints ?? 0, icon: CheckCircle2, color: 'text-[var(--primary)]' },
          { label: 'openCount', val: k.pendingComplaints ?? 0, icon: Clock, color: 'text-amber-500' },
          { label: 'escalated', val: k.escalatedComplaints ?? 0, icon: AlertTriangle, color: 'text-rose-600' },
          { label: 'slaLabel', val: k.totalComplaints && k.slaCompliancePct != null ? `${k.slaCompliancePct}%` : '—', icon: ShieldCheck, color: 'text-[var(--primary)]' },
          { label: 'resolutionTime', val: k.resolvedComplaints ? `${k.avgResolutionHours} h` : '—', icon: Clock, color: 'text-indigo-600' },
          {
            label: 'emergencyTime',
            val: k.emergencyAvgResponseHours != null ? `${k.emergencyAvgResponseHours} h` : '—',
            icon: AlertTriangle,
            color: 'text-rose-600',
          },
          { label: 'flagRate', val: k.totalComplaints ? `${k.fakeRatePct}%` : '—', icon: ShieldCheck, color: 'text-amber-600' },
          { label: 'duplicateRate', val: k.totalComplaints ? `${k.duplicateRatePct}%` : '—', icon: Filter, color: 'text-slate-600' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="civic-card p-4 flex items-center gap-3">
              <Icon className={`w-5 h-5 ${item.color} shrink-0`} />
              <div>
                <div className="text-lg font-display font-bold">{loading ? '…' : metrics ? item.val : '—'}</div>
                <div className="text-[11px] text-slate-500">{t(item.label)}</div>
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
          <h3 className="font-display font-bold text-base">{t('departmentOutcomes')}</h3>
          <OutcomeChart rows={metrics?.departmentPerformance} escalations/>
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
                  <td className="py-2 pr-2 text-[var(--primary)] font-semibold">{d.resolved}</td>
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
                <td className="py-2 pr-3 text-[var(--primary)] font-semibold">{w.resolved}</td>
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

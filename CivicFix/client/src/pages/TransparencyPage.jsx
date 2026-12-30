import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, PieChart, Pie, Cell, Legend } from 'recharts';
import { ShieldCheck, TrendingUp, AlertTriangle, Building2 } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import BeforeAfterSlider from '../components/BeforeAfterSlider';
import AccountabilityDashboardView from '../components/AccountabilityDashboardView';

const COLORS = ['#00715e', '#e39832', '#438bcc', '#8066b7', '#e16e63', '#14ac9c'];

export default function TransparencyPage() {
  const { addToast } = useAuth();
  const { t } = useLanguage();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/public/summary', { signal:controller.signal }).then(res => setSummary(res.data))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  const topCategories = (summary?.categoryCounts || []).filter(c => c.count > 0)
    .map(c => ({...c, category:t(c.category)}));
  const stats = summary?.stats;
  return (
    <div className="staff-workspace max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="workspace-title">
        <span className="text-xs font-semibold uppercase tracking-wider">{t('dataSource')}</span>
        <h1>{t('reportStats')}</h1>
      </div>
      {error ? <div className="notice error row" role="alert">{t('unavailable')}
        <button className="secondary" onClick={() => { setError(false); setAttempt(n => n + 1); }}>{t('retry')}</button>
      </div> : !stats ? <div className="skeleton h-52" role="status" aria-label={t('pleaseWait')}/> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t('caseCount'), val: stats.totalComplaints, icon: Building2 },
          { label: t('resolved'), val: stats.resolvedComplaints, icon: ShieldCheck },
          { label: t('avgHours'), val: stats.resolvedComplaints && stats.avgResolutionHours != null ? stats.avgResolutionHours + ' h' : '—', icon: TrendingUp },
          { label: t('active'), val: stats.activeComplaints, icon: AlertTriangle },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="civic-card metric-cell p-5 flex items-center gap-3">
              <Icon className="w-6 h-6 text-[var(--primary)]" />
              <div>
                <div className="text-2xl font-display font-bold">{k.val}</div>
                <div className="text-xs text-slate-500">{k.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {!stats.totalComplaints ? <div className="panel muted">{t('noPublic')}</div> : <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 civic-card p-6 space-y-3">
          <h2 className="font-display text-lg font-bold">{t('byCity')}</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary?.cityStats || []}>
                <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend iconType="circle" iconSize={10}/>
                <Bar dataKey="resolved" name={t('resolved')} fill="#00715e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="open" name={t('active')} fill="#e8a748"  radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 civic-card p-6 space-y-3">
          <h2 className="font-display text-lg font-bold">{t('byCategory')}</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={topCategories} dataKey="count" nameKey="category" innerRadius={46} outerRadius={78}>
                  {topCategories.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend iconType="circle" iconSize={9} wrapperStyle={{fontSize:11, maxHeight:70, overflow:'auto'}}/>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>}
      </>}

      {/* Interactive Public Accountability Dashboard (Filters, Heatmap, SLA, Rankings & Exports) */}
      <AccountabilityDashboardView mode="public" onToast={addToast} />

      {/* Before/After Proof Grid */}
      {summary?.beforeAfterShowcase?.length > 0 && <div className="space-y-4">
        <h2 className="font-display text-xl font-bold">{t('beforeAfter')}</h2>
        <div className="grid md:grid-cols-2 gap-6">
          {(summary?.beforeAfterShowcase || []).map((item) => (
            <div key={item._id} className="civic-card p-4 space-y-3">
              <BeforeAfterSlider beforeImage={item.beforeImage} afterImage={item.afterImage} />
              <div className="text-xs">
                <span className="font-bold text-[var(--primary)]">{item.complaintId}</span> • {item.city}{item.isDemoData && ' · ' + t('demoRecord')}
                <div className="font-semibold text-sm mt-0.5">{item.title}</div>
                <p className="text-slate-500 mt-1">{item.resolutionNotes}</p>
              </div>
            </div>
          ))}
        </div>
      </div>}
    </div>
  );
}

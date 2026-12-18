import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, PieChart, Pie, Cell } from 'recharts';
import { ShieldCheck, TrendingUp, AlertTriangle, Building2 } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import BeforeAfterSlider from '../components/BeforeAfterSlider';
import AccountabilityDashboardView from '../components/AccountabilityDashboardView';

const COLORS = ['#2563EB', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#14B8A6'];

export default function TransparencyPage() {
  const { addToast } = useAuth();
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    api.get('/public/summary').then((res) => setSummary(res.data)).catch(() => {});
  }, []);

  const topCategories = (summary?.categoryCounts || []).filter((c) => c.count > 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
            Open Civic Data • Simulated Demonstration Metrics
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Public Transparency & AI Trend Dashboard</h1>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Tracked', val: summary?.stats?.totalComplaints || 0, icon: Building2 },
          { label: 'Resolved Cases', val: summary?.stats?.resolvedComplaints || 0, icon: ShieldCheck },
          { label: 'Avg Turnaround', val: `${summary?.stats?.avgResolutionHours || 22}h`, icon: TrendingUp },
          { label: 'Active Open Cases', val: summary?.stats?.activeComplaints || 0, icon: AlertTriangle },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="civic-card p-5 flex items-center gap-3">
              <Icon className="w-6 h-6 text-[#2563EB]" />
              <div>
                <div className="text-2xl font-display font-bold">{k.val}</div>
                <div className="text-xs text-slate-500">{k.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 civic-card p-6 space-y-3">
          <h2 className="font-display text-lg font-bold">City-Wise Grievance Resolution (AP Pilot)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary?.cityStats || []}>
                <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="resolved" name="Resolved" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="open" name="Open" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 civic-card p-6 space-y-3">
          <h2 className="font-display text-lg font-bold">AI Category Trend Share</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={topCategories} dataKey="count" nameKey="category" innerRadius={48} outerRadius={82}>
                  {topCategories.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Interactive Public Accountability Dashboard (Filters, Heatmap, SLA, Rankings & Exports) */}
      <AccountabilityDashboardView mode="public" onToast={addToast} />

      {/* Before/After Proof Grid */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-bold">Verified Before & After Evidence</h2>
        <div className="grid md:grid-cols-2 gap-6">
          {(summary?.beforeAfterShowcase || []).map((item) => (
            <div key={item._id} className="civic-card p-4 space-y-3">
              <BeforeAfterSlider beforeImage={item.beforeImage} afterImage={item.afterImage} />
              <div className="text-xs">
                <span className="font-bold text-[#2563EB]">{item.complaintId}</span> • {item.city}
                <div className="font-semibold text-sm mt-0.5">{item.title}</div>
                <p className="text-slate-500 mt-1">{item.resolutionNotes}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

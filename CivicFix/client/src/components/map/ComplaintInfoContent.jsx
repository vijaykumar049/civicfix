import React from 'react';

export default function ComplaintInfoContent({ complaint, color, t, onOpenTimeline }) {
  const coordinates = complaint?.location?.coordinates || [];
  const lng = Number(coordinates[0]);
  const lat = Number(coordinates[1]);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const handleOpen = (event) => {
    event.preventDefault();
    onOpenTimeline?.(complaint);
  };

  return (
    <div className="min-w-[210px] space-y-1.5 text-slate-800">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-[#2563EB]">{complaint.complaintId}</span>
        <span
          className="text-[10px] px-2 py-0.5 rounded-full font-semibold text-white"
          style={{ backgroundColor: color }}
        >
          {t(complaint.status)}
        </span>
      </div>
      <div className="font-semibold text-xs leading-snug">{complaint.title}</div>
      <div className="text-[11px] text-slate-600">
        {t(complaint.category)} · {t('priority')} <strong>{t(complaint.priority)}</strong>
      </div>
      <div className="text-[11px] text-slate-500">
        {complaint.wardName}, {complaint.city}
      </div>
      {hasCoords && (
        <div className="text-[11px] font-mono text-slate-700 bg-slate-100 px-2 py-1 rounded">
          {t('latitude')} {lat.toFixed(6)} • {t('longitude')} {lng.toFixed(6)}
        </div>
      )}
      <a
        href={`/track/${complaint.complaintId}`}
        onClick={handleOpen}
        className="inline-block text-xs font-semibold text-[#2563EB] hover:underline pt-1"
      >
        {t('viewTimeline')} →
      </a>
    </div>
  );
}

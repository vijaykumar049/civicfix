import { useLanguage } from '../context/LanguageContext';
import ProtectedImage from './ProtectedImage';
import React, { useState } from 'react';

export default function BeforeAfterSlider({
  beforeImage,
  afterImage,
  beforeLabel,
  afterLabel,
  className = '',
}) {
  const { t } = useLanguage();
  const [position, setPosition] = useState(50);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl select-none bg-slate-900 ${className}`}>
      <div className="relative w-full aspect-[16/10]">
        {/* After image (full width base) */}
        <ProtectedImage
          src={afterImage}
          alt={afterLabel || t('afterRepair')}
          className="absolute inset-0 w-full h-full object-cover"
          draggable={false}
        />

        {/* Before image clipped to slider position */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <ProtectedImage
            src={beforeImage}
            alt={beforeLabel || t('beforeRepair')}
            className="w-full h-full object-cover"
            draggable={false}
          />
        </div>

        {/* Vertical divider line */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-md pointer-events-none"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg flex items-center justify-center text-xs font-bold border border-slate-200">
            ↔
          </div>
        </div>

        {/* Labels */}
        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-semibold backdrop-blur-sm">
          {beforeLabel || t('beforeRepair')}
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-[#006856]/90 text-white text-xs font-semibold backdrop-blur-sm">
          {afterLabel || t('afterRepair')}
        </span>

        {/* Accessible range input overlay */}
        <input
          type="range"
          min="0"
          max="100"
          value={position}
          aria-label={t('beforeAfter')}
          onChange={(e) => setPosition(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
    </div>
  );
}

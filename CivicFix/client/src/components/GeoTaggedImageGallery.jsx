import ProtectedImage from './ProtectedImage';
import React, { useMemo, useState } from 'react';
import { MapPin, Clock, ShieldCheck, Camera } from 'lucide-react';
import ComplaintMap from './ComplaintMap';

export default function GeoTaggedImageGallery({
  images = [],
  fallbackLocation = null,
  submitLocation = null,
  isPrivacyProtected = false,
  complaintCode = '',
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  const activeImage = images[selectedIdx] || images[0] || null;

  const mapCoords = useMemo(() => {
    const g = activeImage?.geoTag;
    if (g && Number.isFinite(g.lat) && Number.isFinite(g.lng)) {
      return {
        lat: g.lat,
        lng: g.lng,
        accuracyMeters: g.accuracyMeters,
        capturedAt: g.capturedAt,
      };
    }
    if (submitLocation && Number.isFinite(submitLocation.lat) && Number.isFinite(submitLocation.lng)) {
      return submitLocation;
    }
    if (fallbackLocation && Number.isFinite(fallbackLocation.lat) && Number.isFinite(fallbackLocation.lng)) {
      return { lat: fallbackLocation.lat, lng: fallbackLocation.lng, accuracyMeters: null, capturedAt: null };
    }
    return null;
  }, [activeImage, submitLocation, fallbackLocation]);

  if (!images || images.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Main Image with Coordinates Overlay */}
      {activeImage && (
        <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900">
          <ProtectedImage
            src={activeImage.url}
            alt={activeImage.caption || `Complaint evidence ${complaintCode}`}
            className="w-full h-64 sm:h-72 object-cover"
          />

          {/* Top badges */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-sm">
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              {activeImage.captureMethod === 'getUserMedia'
                ? 'Live Browser Camera'
                : activeImage.captureMethod === 'camera_input'
                ? 'Live Device Camera'
                : 'Evidence Photo'}
            </span>

            {activeImage.hasExifGeoTag && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-600/90 text-white text-[11px] font-semibold flex items-center gap-1 backdrop-blur-sm">
                <ShieldCheck className="w-3.5 h-3.5" /> EXIF Geo-Tagged
              </span>
            )}
          </div>

          {/* Coordinates Overlay */}
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent p-3.5 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-mono text-emerald-300">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                {mapCoords ? (
                  <span>
                    {Number(mapCoords.lat).toFixed(6)}, {Number(mapCoords.lng).toFixed(6)}
                    {mapCoords.accuracyMeters !== null && mapCoords.accuracyMeters !== undefined
                      ? ` (±${mapCoords.accuracyMeters}m)`
                      : ''}
                    {isPrivacyProtected ? ' • Masked' : ''}
                  </span>
                ) : (
                  <span>Coordinates attached to complaint</span>
                )}
              </div>

              {(activeImage.geoTag?.capturedAt || activeImage.uploadedAt) && (
                <div className="flex items-center gap-1 text-[11px] text-slate-300">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>{new Date(activeImage.geoTag?.capturedAt || activeImage.uploadedAt).toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Thumbnails if multiple photos */}
      {images.length > 1 && (
        <div className="grid grid-cols-3 gap-2.5">
          {images.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSelectedIdx(i)}
              className={`relative rounded-xl overflow-hidden border-2 transition-all text-left ${
                i === selectedIdx ? 'border-[#2563EB] ring-2 ring-blue-500/30' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <ProtectedImage src={img.url} alt={`Evidence ${i + 1}`} className="w-full h-20 object-cover" />
              {img.geoTag?.lat !== null && img.geoTag?.lat !== undefined && (
                <div className="absolute bottom-0 inset-x-0 bg-slate-950/80 text-emerald-300 text-[9px] font-mono px-1.5 py-0.5 truncate">
                  {Number(img.geoTag.lat).toFixed(4)}, {Number(img.geoTag.lng).toFixed(4)}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Small Map Preview */}
      {mapCoords && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
              <MapPin className="w-4 h-4 text-[#2563EB]" />
              Capture Location Map Preview
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {Number(mapCoords.lat).toFixed(6)}, {Number(mapCoords.lng).toFixed(6)}
            </span>
          </div>
          <ComplaintMap
            selectable
            center={[mapCoords.lat, mapCoords.lng]}
            zoom={16}
            heightClass="h-[190px]"
            selectedPosition={{ lat: mapCoords.lat, lng: mapCoords.lng }}
            accuracyRadiusMeters={mapCoords.accuracyMeters}
          />
        </div>
      )}
    </div>
  );
}

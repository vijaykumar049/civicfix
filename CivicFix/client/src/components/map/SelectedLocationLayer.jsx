import { useEffect } from 'react';
import { buildCircleIcon, SELECTED_MARKER_COLOR, SELECTED_MARKER_SIZE } from '../../utils/mapMarkers';

const MAX_ACCURACY_RADIUS_METERS = 500;

/**
 * Draws the selected GPS position marker and its optional accuracy circle on a Google Map.
 */
export default function SelectedLocationLayer({ map, maps, selectedPosition, accuracyRadiusMeters, searchRadiusMeters }) {
  const lat = Number(selectedPosition?.lat);
  const lng = Number(selectedPosition?.lng);
  const radius = Number(accuracyRadiusMeters);

  useEffect(() => {
    if (!map || !maps || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;

    const overlays = [];
    if (searchRadiusMeters > 0) {
      overlays.push(new maps.Circle({
        map, center:{ lat, lng }, radius:searchRadiusMeters, clickable:false,
        strokeColor:'#00715e', strokeOpacity:0.85, strokeWeight:2, fillColor:'#00715e', fillOpacity:0.055,
      }));
    }
    if (Number.isFinite(radius) && radius > 0) {
      overlays.push(
        new maps.Circle({
          map,
          center: { lat, lng },
          radius: Math.min(MAX_ACCURACY_RADIUS_METERS, radius),
          strokeColor: '#2563EB',
          strokeOpacity: 1,
          strokeWeight: 1.5,
          fillColor: '#3B82F6',
          fillOpacity: 0.14,
        })
      );
    }

    overlays.push(
      new maps.Marker({
        map,
        position: { lat, lng },
        icon: buildCircleIcon(maps, SELECTED_MARKER_COLOR, SELECTED_MARKER_SIZE),
        title: 'Selected location',
        zIndex: 10,
      })
    );

    return () => {
      for (const overlay of overlays) overlay.setMap(null);
    };
  }, [map, maps, lat, lng, radius, searchRadiusMeters]);

  return null;
}

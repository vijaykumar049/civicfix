import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ComplaintInfoContent from './ComplaintInfoContent';
import {
  buildCircleIcon,
  buildClusterIcon,
  clusterComplaints,
  complaintCoordinates,
  complaintStatusColor,
  DEFAULT_MAP_ZOOM,
} from '../../utils/mapMarkers';

const HEAT_RADIUS_METERS = { Emergency: 1150, Critical: 950, High: 700 };
const DEFAULT_HEAT_RADIUS_METERS = 480;
const HEAT_COLORS = { Emergency: '#ef4444', Critical: '#ef4444', High: '#f97316' };
const DEFAULT_HEAT_COLOR = '#f97316';
const CLUSTER_ZOOM_STEP = 3;
const CLUSTER_MAX_ZOOM = 15;
const INFO_WINDOW_MAX_WIDTH = 300;

function heatRadiusForPriority(priority) {
  return HEAT_RADIUS_METERS[priority] || DEFAULT_HEAT_RADIUS_METERS;
}

function heatColorForPriority(priority) {
  return HEAT_COLORS[priority] || DEFAULT_HEAT_COLOR;
}

/**
 * Renders complaint markers, zoom-aware clusters, heat circles and InfoWindows directly on a
 * Google Map instance. Returns null: all drawing happens through the Maps JavaScript API.
 */
export default function ComplaintMarkersLayer({
  map,
  maps,
  complaints = [],
  showClusters = true,
  showHeatmap = false,
  t,
  onOpenTimeline,
}) {
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? DEFAULT_MAP_ZOOM);
  const translateRef = useRef(t);
  translateRef.current = t;
  const openTimelineRef = useRef(onOpenTimeline);
  openTimelineRef.current = onOpenTimeline;

  useEffect(() => {
    if (!map) return undefined;
    const syncZoom = () => setZoom(map.getZoom());
    syncZoom();
    const listener = map.addListener('zoom_changed', syncZoom);
    return () => listener.remove();
  }, [map]);

  useEffect(() => {
    if (!map || !maps) return undefined;

    const overlays = [];
    let infoWindow = null;
    let infoRoot = null;

    const closeInfoWindow = () => {
      if (infoWindow) {
        infoWindow.close();
        infoWindow = null;
      }
      if (infoRoot) {
        const root = infoRoot;
        infoRoot = null;
        // Defer so React finishes the current commit before tearing down the portal root.
        setTimeout(() => {
          try {
            root.unmount();
          } catch {
            /* root already unmounted */
          }
        }, 0);
      }
    };

    const openInfoWindow = (complaint, marker) => {
      closeInfoWindow();
      const node = document.createElement('div');
      infoRoot = createRoot(node);
      infoRoot.render(
        <ComplaintInfoContent
          complaint={complaint}
          color={complaintStatusColor(complaint)}
          t={(key) => translateRef.current(key)}
          onOpenTimeline={(item) => openTimelineRef.current?.(item)}
        />
      );
      infoWindow = new maps.InfoWindow({ content: node, maxWidth: INFO_WINDOW_MAX_WIDTH });
      infoWindow.addListener('closeclick', closeInfoWindow);
      infoWindow.open({ map, anchor: marker });
    };

    if (showHeatmap) {
      for (const complaint of complaints) {
        const coords = complaintCoordinates(complaint);
        if (!coords) continue;
        overlays.push(
          new maps.Circle({
            map,
            center: coords,
            radius: heatRadiusForPriority(complaint.priority),
            fillColor: heatColorForPriority(complaint.priority),
            fillOpacity: 0.24,
            strokeOpacity: 0,
            clickable: false,
          })
        );
      }
    }

    for (const item of clusterComplaints(complaints, showClusters, zoom)) {
      if (item.type === 'cluster') {
        const clusterMarker = new maps.Marker({
          map,
          position: { lat: item.lat, lng: item.lng },
          icon: buildClusterIcon(maps, item.count),
          title: `${item.count} complaints`,
          zIndex: 5,
        });
        clusterMarker.addListener('click', () => {
          map.setCenter({ lat: item.lat, lng: item.lng });
          map.setZoom(Math.min(CLUSTER_MAX_ZOOM, zoom + CLUSTER_ZOOM_STEP));
        });
        overlays.push(clusterMarker);
        continue;
      }

      const marker = new maps.Marker({
        map,
        position: { lat: item.lat, lng: item.lng },
        icon: buildCircleIcon(maps, complaintStatusColor(item.complaint)),
        title: item.complaint.title || item.complaint.complaintId || 'Complaint',
      });
      marker.addListener('click', () => openInfoWindow(item.complaint, marker));
      overlays.push(marker);
    }

    return () => {
      closeInfoWindow();
      for (const overlay of overlays) overlay.setMap(null);
    };
  }, [map, maps, complaints, showClusters, showHeatmap, zoom]);

  return null;
}

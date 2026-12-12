import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { AckCoverageStatus, ShelterStatus, SosPriority, SosStatus } from '@resqgrid/contracts';

export interface MapVillage { id: string; lat: number; lng: number; label: string; ack: AckCoverageStatus }
export interface MapShelter { id: string; lat: number; lng: number; label: string; status: ShelterStatus }
export interface MapSos { id: string; lat: number; lng: number; label: string; priority: SosPriority; status: SosStatus }

/**
 * Colours differ in lightness as well as hue (dark green / light amber / mid red), and the legend
 * always repeats them in words, so the map never relies on colour alone.
 */
export const ACK_COLOUR: Record<AckCoverageStatus, string> = { acknowledged: '#14652F', citizens_only: '#F2B21B', pending: '#C62828' };
export const SHELTER_COLOUR: Record<ShelterStatus, string> = { ready: '#14652F', filling: '#F2B21B', full: '#C62828', stale: '#6B7280' };
const SOS_RADIUS: Record<SosPriority, number> = { critical: 13, high: 11, normal: 9, low: 7 };

const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

/** A text-only element for tooltips/popups (names come from data: never parsed as HTML). */
function textEl(text: string, sub?: string): HTMLElement {
  const el = document.createElement('div');
  const b = document.createElement('strong');
  b.textContent = text;
  el.appendChild(b);
  if (sub) {
    const s = document.createElement('div');
    s.textContent = sub;
    el.appendChild(s);
  }
  return el;
}

function shelterIcon(status: ShelterStatus): L.DivIcon {
  const el = document.createElement('div');
  el.style.cssText = `width:16px;height:16px;border-radius:3px;background:${SHELTER_COLOUR[status]};border:2px solid #fff;box-shadow:0 0 0 1px #102A43,0 1px 3px rgba(16,42,67,.35)`;
  return L.divIcon({ html: el, className: 'rqg-shelter-marker', iconSize: [16, 16], iconAnchor: [8, 8] });
}

interface Props {
  villages?: readonly MapVillage[];
  shelters?: readonly MapShelter[];
  sos?: readonly MapSos[];
  /** Centre on this point (e.g. A4's single SOS) instead of fitting all markers. */
  focus?: { lat: number; lng: number; zoom?: number };
  onSosClick?: (id: string) => void;
  /** Tailwind height classes; defaults to 300 px on phones, 420 px from md up. */
  heightClass?: string;
  showLegend?: boolean;
  labels?: { shelterStatus: (s: ShelterStatus) => string; sosPriority: (p: SosPriority) => string; ack: (a: AckCoverageStatus) => string };
  /** Optional "You are here" point (citizen GPS), drawn as a blue dot and included when fitting. */
  you?: { lat: number; lng: number; label: string };
  /** Which legend rows to show (default: villages, shelter, SOS). */
  legend?: readonly ('villages' | 'shelters' | 'shelterStatus' | 'sos' | 'you')[];
}

/** Leaflet map (no react-leaflet). Safe under StrictMode double-mount; markers redraw on data change without resetting the view. */
export function MapView({ villages = [], shelters = [], sos = [], focus, onSosClick, heightClass = 'h-[300px] md:h-[420px]', showLegend = true, labels, you, legend = ['villages', 'shelters', 'sos'] }: Props) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);
  const clickRef = useRef(onSosClick);
  clickRef.current = onSosClick;
  const [tilesFailed, setTilesFailed] = useState(false);

  // Create once per mount; StrictMode's mount → unmount → mount removes and recreates cleanly.
  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    map.setView([19.75, 85.63], 11);
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' })
      .on('tileerror', () => setTilesFailed(true))
      .on('tileload', () => setTilesFailed(false))
      .addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    fittedRef.current = false;
    // The container may get its final size after first paint (grid layout); fix tile gaps.
    const id = setTimeout(() => map.invalidateSize(), 50);
    return () => {
      clearTimeout(id);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const points: L.LatLngExpression[] = [];

    for (const v of villages) {
      const m = L.circleMarker([v.lat, v.lng], { radius: 9, color: '#102A43', weight: 1.5, fillColor: ACK_COLOUR[v.ack], fillOpacity: 0.9 });
      m.bindTooltip(textEl(v.label, labels?.ack(v.ack)));
      layer.addLayer(m);
      points.push([v.lat, v.lng]);
    }
    for (const s of shelters) {
      const m = L.marker([s.lat, s.lng], { icon: shelterIcon(s.status), keyboard: false });
      m.bindTooltip(textEl(s.label, labels?.shelterStatus(s.status)));
      layer.addLayer(m);
      points.push([s.lat, s.lng]);
    }
    for (const o of sos) {
      const m = L.circleMarker([o.lat, o.lng], { radius: SOS_RADIUS[o.priority], color: '#FFFFFF', weight: 2, fillColor: '#DC2626', fillOpacity: 0.95 });
      m.bindTooltip(textEl(o.label, labels?.sosPriority(o.priority)));
      m.on('click', () => clickRef.current?.(o.id));
      layer.addLayer(m);
      points.push([o.lat, o.lng]);
    }

    if (you) {
      const m = L.circleMarker([you.lat, you.lng], { radius: 8, color: '#FFFFFF', weight: 3, fillColor: '#1D4ED8', fillOpacity: 1 });
      m.bindTooltip(textEl(you.label));
      layer.addLayer(m);
      points.push([you.lat, you.lng]);
    }

    if (focus) {
      map.setView([focus.lat, focus.lng], focus.zoom ?? 14);
    } else if (!fittedRef.current && points.length > 0) {
      // Fit once: later polls keep the officer's own zoom and pan.
      if (points.length === 1) map.setView(points[0]!, 14);
      else map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
      fittedRef.current = true;
    }
  }, [villages, shelters, sos, focus?.lat, focus?.lng, focus?.zoom, labels, you?.lat, you?.lng, you?.label]);

  const empty = villages.length + shelters.length + sos.length === 0;

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200 shadow-[inset_0_0_0_1px_rgba(16,42,67,0.03)]">
        <div ref={host} className={`${heightClass} w-full bg-slate-200`} role="region" aria-label={t('map.label')} />
        {tilesFailed && (
          <p role="status" className="absolute inset-x-2 top-2 z-[500] rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">
            {t('map.tilesOffline')}
          </p>
        )}
        {empty && (
          <p className="pointer-events-none absolute inset-x-0 bottom-3 z-[500] text-center"><span className="inline-block rounded-full bg-white/95 px-3 py-1 text-sm font-semibold text-slate-700 shadow-sm">{t('map.empty')}</span></p>
        )}
      </div>
      {showLegend && (
        <ul aria-label={t('map.legend')} className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium text-slate-700">
          {legend.includes('villages') && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3 w-3 rounded-full border border-slate-900" style={{ background: ACK_COLOUR.acknowledged }} aria-hidden="true" />{t('map.villageAck')}</li>}
          {legend.includes('villages') && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3 w-3 rounded-full border border-slate-900" style={{ background: ACK_COLOUR.citizens_only }} aria-hidden="true" />{t('map.villageCitizens')}</li>}
          {legend.includes('villages') && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3 w-3 rounded-full border border-slate-900" style={{ background: ACK_COLOUR.pending }} aria-hidden="true" />{t('map.villagePending')}</li>}
          {legend.includes('shelters') && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3 w-3 rounded-sm border border-slate-900" style={{ background: SHELTER_COLOUR.ready }} aria-hidden="true" />{t('map.shelter')}</li>}
          {legend.includes('sos') && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-red-600 shadow-[0_0_0_1px_#102A43]" aria-hidden="true" />{t('map.sos')}</li>}
          {legend.includes('shelterStatus') && (['ready', 'filling', 'full', 'stale'] as const).map((st) => (
            <li key={st} className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3 w-3 rounded-sm border border-slate-900" style={{ background: SHELTER_COLOUR[st] }} aria-hidden="true" />{labels?.shelterStatus(st) ?? st}</li>
          ))}
          {legend.includes('you') && you && <li className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 ring-1 ring-inset ring-slate-200"><span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-700 shadow-[0_0_0_1px_#102A43]" aria-hidden="true" />{you.label}</li>}
        </ul>
      )}
    </div>
  );
}

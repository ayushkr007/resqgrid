/* Drawings for the public landing page: inline SVG only, no image or icon libraries. */

const ICONS = {
  bell: 'M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0',
  connect: 'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  layers: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  wifiOff: 'M2 9a15 15 0 015-3M22 9a15 15 0 00-9-3.9M5 12.5a10 10 0 014-2.4M19 12.5a10 10 0 00-2-1.4M8.5 16a5 5 0 017 0M12 19.5h.01M3 3l18 18',
  users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  home: 'M3 21V10l9-7 9 7v11M9 21v-6h6v6',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  chart: 'M3 3v18h18M8 17V11M13 17V7M18 17v-4',
  radar: 'M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0M12 12m-5 0a5 5 0 1010 0 5 5 0 10-10 0M12 12l6-6',
  route: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM6 15V9a4 4 0 014-4h4M18 9v6a4 4 0 01-4 4h-4',
  checkCircle: 'M12 22a10 10 0 100-20 10 10 0 000 20zM8 12l3 3 5-6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  play: 'M7 4l13 8-13 8z',
  phone: 'M8 2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2',
  database: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  sync: 'M20 11a8 8 0 00-14.9-4M4 4v4h4M4 13a8 8 0 0014.9 4M20 20v-4h-4',
  building: 'M4 22V4a2 2 0 012-2h8a2 2 0 012 2v18M16 9h2a2 2 0 012 2v11M2 22h20M8 6h4M8 10h4M8 14h4M8 18h4',
  heart: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  x: 'M6 6l12 12M18 6L6 18',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  megaphone: 'M3 10v4h4l8 5V5L7 10zM19 9a4 4 0 010 6',
  clipboard: 'M9 4h6v3H9zM9 5H6a2 2 0 00-2 2v13a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-3M8 13l3 3 5-5',
  signal: 'M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16',
  sos: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16h.01',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18',
  pin: 'M12 21s-7-6.2-7-12a7 7 0 0114 0c0 5.8-7 12-7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
} as const;

export type LIconName = keyof typeof ICONS;

export function LIcon({ name, className = 'h-5 w-5', label }: { name: LIconName; className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The ResQGrid mark: the app's shield with a red cross (same shape as the app icon). */
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lp-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14B8A6" />
          <stop offset="1" stopColor="#0F766E" />
        </linearGradient>
      </defs>
      <path d="M16 2l12 4.5v9c0 7.2-5.1 12.6-12 14.5C9.1 28.1 4 22.7 4 15.5v-9z" fill="url(#lp-logo)" />
      <path d="M14 9h4v5h5v4h-5v5h-4v-5H9v-4h5z" fill="#fff" />
    </svg>
  );
}

// ---- Stylised map of Odisha (approximate outline, for illustration only) -------------------
// Points are [longitude, latitude], traced roughly clockwise from the north-west border.
const OUTLINE: [number, number][] = [
  [83.35, 21.95], [83.9, 22.38], [84.4, 22.58], [85.0, 22.32], [85.4, 22.12], [85.9, 22.22], [86.4, 22.55],
  [86.9, 22.28], [87.45, 21.72], [86.98, 21.42], [86.98, 20.78], [86.75, 20.38], [86.35, 19.98], [85.85, 19.78],
  [85.45, 19.58], [84.98, 19.28], [84.75, 19.08], [84.35, 18.92], [83.9, 18.78], [83.4, 18.32], [82.6, 18.22],
  [82.3, 17.85], [81.72, 17.82], [81.42, 18.32], [81.92, 18.88], [82.32, 19.22], [82.02, 19.72], [82.48, 20.22],
  [82.38, 20.92], [83.02, 21.52],
];
const K = 62;
const px = (lng: number) => (lng - 81.2) * K + 10;
const py = (lat: number) => (22.9 - lat) * K + 10;
const OUTLINE_D = OUTLINE.map(([lng, lat], i) => `${i ? 'L' : 'M'}${px(lng).toFixed(1)} ${py(lat).toFixed(1)}`).join('') + 'Z';

/** Illustrative risk map of coastal Odisha with sample markers. Not live data, not to scale. */
export function OdishaRiskMap({ className = '' }: { className?: string }) {
  const city = (lng: number, lat: number, name: string, dx = 8, dy = 4) => (
    <g>
      <circle cx={px(lng)} cy={py(lat)} r="3.5" fill="#0F172A" />
      <text x={px(lng) + dx} y={py(lat) + dy} fontSize="15" fontWeight="600" fill="#0F172A">{name}</text>
    </g>
  );
  const sos = (lng: number, lat: number) => (
    <g>
      <circle cx={px(lng)} cy={py(lat)} r="9" fill="#DC2626" opacity="0.18" />
      <circle cx={px(lng)} cy={py(lat)} r="5" fill="#DC2626" stroke="#fff" strokeWidth="1.5" />
    </g>
  );
  const shelter = (lng: number, lat: number) => (
    <rect x={px(lng) - 5} y={py(lat) - 5} width="10" height="10" rx="2" fill="#047857" stroke="#fff" strokeWidth="1.5" />
  );
  return (
    <svg viewBox="0 0 480 350" className={className} role="img" aria-label="Illustrative map of Odisha: a sample cyclone approaching the coast, with higher-risk coastal areas shaded, sample SOS requests and shelters">
      <defs>
        <clipPath id="lp-odisha"><path d={OUTLINE_D} /></clipPath>
        <radialGradient id="lp-hot"><stop offset="0" stopColor="#DC2626" stopOpacity="0.85" /><stop offset="1" stopColor="#DC2626" stopOpacity="0" /></radialGradient>
        <radialGradient id="lp-warm"><stop offset="0" stopColor="#F97316" stopOpacity="0.8" /><stop offset="1" stopColor="#F97316" stopOpacity="0" /></radialGradient>
        <radialGradient id="lp-mild"><stop offset="0" stopColor="#FACC15" stopOpacity="0.85" /><stop offset="1" stopColor="#FACC15" stopOpacity="0" /></radialGradient>
        <linearGradient id="lp-sea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#CCFBF1" /><stop offset="1" stopColor="#99F6E4" /></linearGradient>
      </defs>
      <rect width="480" height="350" rx="14" fill="url(#lp-sea)" />
      <path d={OUTLINE_D} fill="#BBE7C9" stroke="#0F766E" strokeWidth="1.5" />
      <g clipPath="url(#lp-odisha)">
        <circle cx={px(85.9)} cy={py(19.85)} r="95" fill="url(#lp-hot)" />
        <circle cx={px(86.55)} cy={py(20.45)} r="85" fill="url(#lp-warm)" />
        <circle cx={px(86.95)} cy={py(21.45)} r="80" fill="url(#lp-mild)" />
        <circle cx={px(85.0)} cy={py(19.3)} r="70" fill="url(#lp-mild)" />
      </g>
      {/* sample cyclone track over the Bay of Bengal */}
      <path d={`M${px(88.35)} ${py(17.9)} Q${px(87.6)} ${py(18.9)} ${px(86.3)} ${py(19.7)}`} fill="none" stroke="#B91C1C" strokeWidth="2" strokeDasharray="5 5" />
      <g transform={`translate(${px(88.1)} ${py(18.35)})`}>
        <circle r="22" fill="#fff" opacity="0.9" />
        <path d="M0 -14a14 14 0 0114 14M0 14a14 14 0 01-14-14M-6 -6a8 8 0 0112 0M6 6a8 8 0 01-12 0" fill="none" stroke="#B91C1C" strokeWidth="3" strokeLinecap="round" />
        <circle r="3" fill="#B91C1C" />
      </g>
      <text x={px(86.9)} y={py(17.75)} fontSize="15" fontStyle="italic" fill="#115E59">Bay of Bengal</text>
      {shelter(85.75, 19.98)}{shelter(86.45, 20.5)}{shelter(86.75, 21.3)}{shelter(85.1, 19.45)}
      {sos(86.12, 19.98)}{sos(86.6, 20.62)}{sos(85.3, 19.55)}
      {city(85.82, 20.3, 'Bhubaneswar', -100, -8)}
      {city(85.83, 19.81, 'Puri', 6, 22)}
      {city(86.93, 21.49, 'Balasore', -78, 4)}
    </svg>
  );
}

/** Abstract coastal scene: cyclone clouds, rain and a coastline with homes. Decorative. */
export function CoastArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 300" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lp-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#334155" /><stop offset="1" stopColor="#64748B" /></linearGradient>
        <linearGradient id="lp-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0F766E" /><stop offset="1" stopColor="#134E4A" /></linearGradient>
      </defs>
      <rect width="420" height="300" fill="url(#lp-sky)" />
      <g fill="#475569" opacity="0.9">
        <ellipse cx="90" cy="60" rx="110" ry="40" /><ellipse cx="250" cy="45" rx="130" ry="42" /><ellipse cx="380" cy="70" rx="90" ry="36" />
      </g>
      <g stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" opacity="0.55">
        {[30, 70, 110, 150, 190, 230, 270, 310, 350, 390].map((x) => <line key={x} x1={x} y1="95" x2={x - 18} y2="150" />)}
      </g>
      <g transform="translate(330 120)" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeLinecap="round" opacity="0.8">
        <path d="M0 -30a30 30 0 0130 30M0 30a30 30 0 01-30-30M-12 -12a17 17 0 0124 0M12 12a17 17 0 01-24 0" />
      </g>
      <path d="M0 210 Q60 196 120 206 T240 204 T420 200 V300 H0Z" fill="url(#lp-water)" />
      <path d="M0 228 Q50 220 100 228 T200 226 T300 228 T420 224" fill="none" stroke="#5EEAD4" strokeWidth="2" opacity="0.6" />
      <path d="M0 250 Q60 242 120 250 T240 248 T420 246" fill="none" stroke="#5EEAD4" strokeWidth="2" opacity="0.4" />
      <path d="M0 200 L140 170 L210 182 L210 212 Q100 204 0 214Z" fill="#1E293B" />
      <g fill="#F8FAFC">
        <path d="M28 196v-16l12-10 12 10v16z" /><path d="M64 190v-14l10-9 10 9v14z" />
      </g>
      <g transform="translate(160 112)">
        <rect x="-7" y="0" width="14" height="64" fill="#F8FAFC" /><rect x="-7" y="18" width="14" height="8" fill="#DC2626" /><rect x="-7" y="40" width="14" height="8" fill="#DC2626" />
        <rect x="-10" y="-10" width="20" height="10" fill="#FACC15" /><path d="M-12 -10h24l-12 -10z" fill="#F8FAFC" />
      </g>
      <g stroke="#0F172A" strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M110 186 Q104 150 92 128" /><path d="M92 128 q-22 -2 -34 10M92 128 q-6 -20 -26 -24M92 128 q14 -16 34 -12M92 128 q18 2 26 16" />
      </g>
    </svg>
  );
}

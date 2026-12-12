/** Inline stroke icons (no icon library). Decorative by default; pass `label` when an icon stands alone. */
const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7',
  shelter: 'M3 21V10l9-7 9 7v11M9 21v-6h6v6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  wifi: 'M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01',
  wifiOff: 'M2 9a15 15 0 015-3M22 9a15 15 0 00-9-3.9M5 12.5a10 10 0 014-2.4M19 12.5a10 10 0 00-2-1.4M8.5 16a5 5 0 017 0M12 19.5h.01M3 3l18 18',
  sync: 'M20 11a8 8 0 00-14.9-4M4 4v4h4M4 13a8 8 0 0014.9 4M20 20v-4h-4',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18',
  dashboard: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
  megaphone: 'M3 10v4h4l8 5V5L7 10zM19 9a4 4 0 010 6',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 3',
  tasks: 'M9 6h12M9 12h12M9 18h12M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  userPlus: 'M10 12a4 4 0 100-8 4 4 0 000 8zM2 21a8 8 0 0116 0M19 8v6M16 11h6',
  logout: 'M15 4h4v16h-4M10 17l5-5-5-5M15 12H3',
  swap: 'M7 7h13l-4-4M17 17H4l4 4',
  cloudUp: 'M7 18a5 5 0 01-.6-10A7 7 0 0120 9a4 4 0 01-1 9M12 12v8M9 15l3-3 3 3',
  key: 'M14 7a4 4 0 11-3.9 5H3v4h3v-2h2v2h2.1A4 4 0 0114 7z',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  check: 'M4 12l5 5L20 6',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  pin: 'M12 21s-7-6.2-7-12a7 7 0 0114 0c0 5.8-7 12-7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  navigate: 'M3 11l18-8-8 18-2-8z',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  chevronRight: 'M9 5l7 7-7 7',
  chevronLeft: 'M15 5l-7 7 7 7',
  phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 005 5L15 12l5 2v4a2 2 0 01-2 2A16 16 0 013 5a2 2 0 012-2z',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  sos: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16h.01',
  x: 'M6 6l12 12M18 6L6 18',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.8 10.8 0 0112 5c6.5 0 10 7 10 7a17.6 17.6 0 01-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2',
} as const;

export type IconName = keyof typeof PATHS;

/** True when the classes already set a size (h-*, w-* or size-*, incl. responsive variants like md:h-6). */
export function hasSize(className: string): boolean {
  return /(^|\s)([a-z0-9]+:)*(h|w|size)-/.test(className);
}

export function Icon({ name, className = '', label }: { name: IconName; className?: string; label?: string }) {
  // An SVG with no width/height grows to fill its container, so always keep the 20 px default
  // unless the caller gives a size. (A class like "text-green" alone must not drop the size.)
  const cls = hasSize(className) ? className : `h-5 w-5 ${className}`.trim();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

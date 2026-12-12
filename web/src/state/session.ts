import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  CONTROL_ROLES, FIELD_ROLES,
  type ActorKind, type CitizenDTO, type Lang, type Role, type StaffUser,
} from '@resqgrid/contracts';
import { defaultLang, setLanguage } from '../i18n';

const DEVICE_KEY = 'resqgrid-device-id';

function fallbackUuid(): string {
  // RFC 4122 v4 from getRandomValues (available even where randomUUID is not, e.g. older WebViews).
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A fresh RFC 4122 v4 id (clientId for acknowledgements, SOS and other offline-safe writes). */
export function newUuid(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : fallbackUuid();
}

let cachedDeviceId: string | null = null;

/** Created once per install and never changed. Ties guest/citizen tokens and offline items to this phone. */
export function getDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    const stored = localStorage.getItem(DEVICE_KEY);
    if (stored) return (cachedDeviceId = stored);
  } catch {
    /* storage blocked */
  }
  const id = newUuid();
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    /* storage blocked: id lives for this session only */
  }
  return (cachedDeviceId = id);
}

interface SessionState {
  token: string | null;
  expiresAt: number | null;
  actorKind: ActorKind | null;
  staff: StaffUser | null;
  citizen: CitizenDTO | null;
  villageId: string | null;
  lang: Lang;
  setStaff: (token: string, expiresAt: number, user: StaffUser) => void;
  setCitizen: (token: string, expiresAt: number, citizen: CitizenDTO) => void;
  setGuest: (token: string, expiresAt: number, villageId: string) => void;
  setLang: (lang: Lang) => void;
  logout: () => void;
}

const safeStorage = createJSONStorage<Partial<SessionState>>(() => ({
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
}));

const signedOut = { token: null, expiresAt: null, actorKind: null, staff: null, citizen: null, villageId: null };

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      ...signedOut,
      lang: defaultLang(),
      setStaff: (token, expiresAt, user) => set({ ...signedOut, token, expiresAt, actorKind: 'staff', staff: user }),
      setCitizen: (token, expiresAt, citizen) =>
        set({ ...signedOut, token, expiresAt, actorKind: 'citizen', citizen, villageId: citizen.villageId }),
      setGuest: (token, expiresAt, villageId) => set({ ...signedOut, token, expiresAt, actorKind: 'guest', villageId }),
      setLang: (lang) => {
        setLanguage(lang);
        set({ lang });
      },
      logout: () => set(signedOut),
    }),
    {
      name: 'resqgrid-session',
      storage: safeStorage,
      partialize: (s) => ({
        token: s.token, expiresAt: s.expiresAt, actorKind: s.actorKind, staff: s.staff,
        citizen: s.citizen, villageId: s.villageId, lang: s.lang,
      }),
    },
  ),
);

export const isControlRole = (r: Role | undefined | null): boolean => !!r && (CONTROL_ROLES as readonly Role[]).includes(r);
export const isFieldRole = (r: Role | undefined | null): boolean => !!r && (FIELD_ROLES as readonly Role[]).includes(r);

/** Where a signed-in user belongs (plan section 10, item 3). */
export function homePathFor(s: Pick<SessionState, 'actorKind' | 'staff' | 'citizen' | 'villageId'>): string {
  if (s.actorKind === 'staff' && s.staff) {
    if (isControlRole(s.staff.role)) return '/control';
    if (isFieldRole(s.staff.role)) return '/field';
  }
  if (s.actorKind === 'citizen') return s.citizen?.villageId ? '/home' : '/setup/village';
  if (s.actorKind === 'guest') return '/home';
  return '/setup';
}

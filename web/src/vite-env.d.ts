/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_MODE?: 'mock' | 'live';
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_DEFAULT_LANG?: 'or' | 'en';
  readonly VITE_MAP_TILE_URL?: string;
  readonly VITE_SMS_FALLBACK_NUMBER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

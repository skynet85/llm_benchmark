/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Default LM Studio endpoint shown in the config panel.
   * The Docker image builds with "/lmstudio/v1" so requests go through nginx
   * (same origin → no CORS). Local `npm run dev` falls back to localhost:1234.
   */
  readonly VITE_DEFAULT_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

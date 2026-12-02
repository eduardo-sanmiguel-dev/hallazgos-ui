/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_API_ORIGIN: string;
  readonly VITE_APP_VERSION: string;
  readonly VITE_OPENOBSERVE_SITE: string;
  readonly VITE_OPENOBSERVE_CLIENT_TOKEN: string;
  readonly VITE_OPENOBSERVE_ORG: string;
  // Solo con valor en modo development (scripts/dev-login.mjs).
  readonly VITE_DEV_LOGIN_EMAIL: string;
  readonly VITE_DEV_LOGIN_PASSWORD: string;
}

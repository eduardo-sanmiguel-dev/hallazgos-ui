// Valores con que se prellenan los formularios de acceso al desarrollar.
// Salen de .env.development (no versionado) y solo existen en modo
// development: en cualquier otro build se reemplazan por "", así que el
// JavaScript público nunca lleva un correo ni una contraseña.
export const DEV_LOGIN_KEYS = ["VITE_DEV_LOGIN_EMAIL", "VITE_DEV_LOGIN_PASSWORD"];

/**
 * @param {string} mode
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string>}
 */
export function devLoginEnv(mode, env) {
  return Object.fromEntries(
    DEV_LOGIN_KEYS.map((key) => [key, mode === "development" ? (env[key] ?? "") : ""]),
  );
}

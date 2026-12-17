// Registro del service worker (dist/sw.js, ver scripts/service-worker.mjs):
// guarda en el teléfono los archivos con hash de /assets/ para no volver a
// descargarlos con señal débil. Nunca guarda el HTML, así que cada carga y
// cada recarga tras un deploy (DeploymentUpdates) usan la versión vigente.
import { isBotNavigator, isLocalHostname, type NavigatorLike } from "@shared/utils/rum";

export const SERVICE_WORKER_URL = "/sw.js";

interface ServiceWorkerEnv {
  mode: string;
  hostname: string;
  navigator: NavigatorLike & {
    serviceWorker?: Pick<ServiceWorkerContainer, "register">;
  };
}

/**
 * Solo en producción y en el dominio real: en local y en las pruebas
 * (Playwright es navegador automatizado) los archivos se piden a la red, y las
 * intercepciones de `page.route` siguen funcionando.
 */
export const shouldRegisterServiceWorker = ({ mode, hostname, navigator }: ServiceWorkerEnv) =>
  mode === "production" &&
  !!navigator.serviceWorker &&
  !isLocalHostname(hostname) &&
  !isBotNavigator(navigator);

export async function registerServiceWorker(env: ServiceWorkerEnv) {
  if (!shouldRegisterServiceWorker(env)) return;
  try {
    // updateViaCache "none": al buscar una versión nueva del worker nunca se
    // usa la caché HTTP (además, el servidor lo entrega con no-store).
    await env.navigator.serviceWorker!.register(SERVICE_WORKER_URL, { updateViaCache: "none" });
  } catch {
    // Sin worker la app funciona igual (descarga de la red como antes).
  }
}

/** Registra tras la carga: no compite con la descarga de la primera pantalla. */
export function registerServiceWorkerAfterLoad() {
  if (typeof window === "undefined") return;
  const register = () =>
    void registerServiceWorker({
      mode: import.meta.env.MODE,
      hostname: window.location.hostname,
      navigator: window.navigator,
    });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

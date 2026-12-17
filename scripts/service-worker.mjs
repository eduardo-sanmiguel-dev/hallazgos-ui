// Service worker de la UI (dist/sw.js, lo escribe el build en vite.config.ts).
//
// Para qué: en planta, con señal débil, una visita sin caché descargaba más de
// 100 archivos de /assets/ (RUM: el HTML tardó 23 s y los JS 18 s en promedio).
// La caché HTTP del navegador ya los guarda un año, pero en celular la vacía
// pronto (es pequeña y la comparten todos los sitios). Cache Storage dura más:
// desde la segunda visita esos archivos salen del teléfono.
//
// Por qué nunca sirve una versión vieja:
// - Solo atiende GET de este mismo origen bajo /assets/. El HTML, la versión
//   del deploy (/deployment-version.json), la API, el WebSocket de versiones y
//   todo lo demás van directo a la red, igual que sin service worker. Cada
//   carga trae el index.html vigente, con los nombres de la versión vigente.
// - Los nombres de /assets/ llevan el hash de su contenido: un archivo que
//   cambia tiene otra URL, así que la caché no puede entregar contenido viejo
//   bajo un nombre nuevo. Lo que no cambió entre versiones conserva su nombre
//   y no se vuelve a descargar.
// - Solo guarda respuestas 200 que no sean HTML (nunca un error ni el
//   index.html de respaldo).
// - Cada build trae aquí su lista de assets y su versión: el archivo cambia en
//   cada deploy, el navegador lo detecta (se entrega con no-store y se
//   registra con updateViaCache "none"), lo activa sin esperar y borra de la
//   caché lo que ya no es de la versión publicada. Las pestañas abiertas se
//   recargan como siempre con el aviso `ui-version` (DeploymentUpdates).
//
// Para apagarlo en una emergencia: publicar un sw.js que solo haga
// `self.registration.unregister()` y borre las cachés `hada-`.

export const SERVICE_WORKER_FILE = "sw.js";
export const ASSET_CACHE_PREFIX = "hada-";
export const ASSET_CACHE = `${ASSET_CACHE_PREFIX}assets-v1`;

/**
 * Archivos del build que el service worker puede guardar: los de assets/
 * salvo source maps (privados) y precomprimidos.
 * @param {string[]} fileNames nombres del bundle, p. ej. "assets/index-abc.js"
 */
export const serviceWorkerAssets = (fileNames) =>
  fileNames
    .filter((name) => name.startsWith("assets/") && !/\.(?:map|gz|br)$/i.test(name))
    .map((name) => `/${name}`)
    .sort();

/**
 * Cuerpo del service worker. Se serializa tal cual en dist/sw.js (sin
 * dependencias ni variables externas) y las pruebas lo ejecutan con un
 * entorno simulado.
 * @param {any} sw el ServiceWorkerGlobalScope (`self`)
 * @param {string} version versión del build (VITE_APP_VERSION)
 * @param {string[]} assets rutas de /assets/ de este build
 * @param {string} cacheName caché de assets
 * @param {string} cachePrefix prefijo de las cachés propias
 */
export function serviceWorkerMain(sw, version, assets, cacheName, cachePrefix) {
  const origin = sw.location.origin;
  const current = new Set(assets.map((path) => new URL(path, origin).href));

  const isAssetRequest = (request) => {
    if (request.method !== "GET" || request.headers.has("range")) return false;
    const url = new URL(request.url);
    return (
      url.origin === origin &&
      url.pathname.startsWith("/assets/") &&
      // Con query no es un asset del build tal cual: que lo resuelva la red.
      !url.search &&
      !/\.(?:map|gz|br)$/i.test(url.pathname)
    );
  };

  const isCacheable = (response) =>
    response.status === 200 &&
    response.type === "basic" &&
    !/text\/html/i.test(response.headers.get("content-type") || "");

  const fromCacheOrNetwork = async (request) => {
    const key = request.url;
    let cache;
    try {
      cache = await sw.caches.open(cacheName);
      const cached = await cache.match(key, { ignoreVary: true });
      if (cached) return cached;
    } catch {
      // Sin Cache Storage (modo privado, cuota): como si no hubiera worker.
      cache = undefined;
    }
    const response = await sw.fetch(request);
    if (cache && isCacheable(response)) {
      // Sin bloquear la respuesta; si no se puede guardar, se pide la próxima vez.
      cache.put(key, response.clone()).catch(() => {});
    }
    return response;
  };

  sw.addEventListener("install", () => {
    // Nada que precargar: se guarda lo que la persona usa, sin gastar datos
    // en pantallas que no abre. Activar en seguida es seguro porque cada URL
    // de /assets/ es inmutable.
    sw.skipWaiting();
  });

  sw.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        try {
          const names = await sw.caches.keys();
          await Promise.all(
            names
              .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
              .map((name) => sw.caches.delete(name)),
          );
          const cache = await sw.caches.open(cacheName);
          const stored = await cache.keys();
          await Promise.all(
            stored
              .filter((request) => !current.has(request.url))
              .map((request) => cache.delete(request)),
          );
        } finally {
          await sw.clients.claim();
        }
      })(),
    );
  });

  sw.addEventListener("fetch", (event) => {
    if (!isAssetRequest(event.request)) return;
    event.respondWith(fromCacheOrNetwork(event.request));
  });

  // Para diagnóstico desde DevTools: qué build controla la página.
  sw.addEventListener("message", (event) => {
    if (event.data === "version" && event.ports?.[0]) event.ports[0].postMessage(version);
  });
}

/**
 * Código de dist/sw.js para un build.
 * @param {{ version: string, assets: string[] }} build
 */
export const buildServiceWorker = ({ version, assets }) =>
  [
    `// Service worker de HADA. Versión ${JSON.stringify(version)}. Generado por scripts/service-worker.mjs.`,
    `(${serviceWorkerMain.toString()})(self, ${JSON.stringify(version)}, ${JSON.stringify(assets)}, ${JSON.stringify(ASSET_CACHE)}, ${JSON.stringify(ASSET_CACHE_PREFIX)});`,
    "",
  ].join("\n");

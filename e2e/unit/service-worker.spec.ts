import { expect, test } from "vite-plus/test";
import { runInNewContext } from "node:vm";

import {
  ASSET_CACHE,
  ASSET_CACHE_PREFIX,
  buildServiceWorker,
  serviceWorkerAssets,
} from "../../scripts/service-worker.mjs";
import { registerServiceWorker, shouldRegisterServiceWorker } from "@shared/utils/serviceWorker";

const ORIGIN = "https://comportarte.com";
const CHROME_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

type Listener = (event: any) => void;

/** Cache Storage en memoria, por URL (como `cache.match(url, { ignoreVary })`). */
function fakeCaches(initial: Record<string, string[]> = {}) {
  const stores = new Map<string, Map<string, Response>>();
  for (const [name, urls] of Object.entries(initial)) {
    stores.set(name, new Map(urls.map((url) => [url, new Response(`cached ${url}`)])));
  }
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      match: async (key: string) => store.get(key)?.clone(),
      put: async (key: string, response: Response) => {
        store.set(key, response);
      },
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => store.delete(request.url),
    };
  };
  return {
    stores,
    api: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
  };
}

/** Ejecuta dist/sw.js tal como lo genera el build, con un entorno simulado. */
function startWorker({
  assets = ["/assets/index-aaa.js", "/assets/page-bbb.js"],
  caches = fakeCaches(),
  respond = (request: Request) =>
    new Response(`network ${request.url}`, { headers: { "content-type": "text/javascript" } }),
}: {
  assets?: string[];
  caches?: ReturnType<typeof fakeCaches>;
  respond?: (request: Request) => Response;
} = {}) {
  const listeners = new Map<string, Listener>();
  const network: string[] = [];
  const state = { skipped: false, claimed: false };
  const sw = {
    location: new URL(`${ORIGIN}/sw.js`),
    caches: caches.api,
    clients: {
      claim: async () => {
        state.claimed = true;
      },
    },
    skipWaiting: () => {
      state.skipped = true;
    },
    fetch: async (request: Request) => {
      network.push(request.url);
      const response = respond(request);
      // `new Response()` es "default"; las del navegador del mismo origen, "basic".
      Object.defineProperty(response, "type", { value: "basic" });
      return response;
    },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  const source = buildServiceWorker({ version: "20261217-1200-abc1234", assets });
  // Como en el navegador: el archivo se ejecuta solo, con `self` como global.
  runInNewContext(source, { self: sw, URL });

  const dispatch = async (type: string, extra: object = {}) => {
    let waited: Promise<unknown> | undefined;
    let responded: Promise<Response> | undefined;
    listeners.get(type)!({
      ...extra,
      waitUntil: (promise: Promise<unknown>) => (waited = promise),
      respondWith: (promise: Promise<Response>) => (responded = promise),
    });
    await waited;
    return responded;
  };
  const fetchEvent = (url: string, init?: RequestInit) =>
    dispatch("fetch", { request: new Request(url, init) });
  // Deja terminar el `cache.put` que no bloquea la respuesta.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  return { caches, network, state, dispatch, fetchEvent, settle };
}

test("la lista de assets del build excluye source maps y precomprimidos", () => {
  expect(
    serviceWorkerAssets([
      "assets/page-bbb.js",
      "assets/index-aaa.js",
      "assets/index-aaa.js.map",
      "assets/index-aaa.js.br",
      "assets/index-aaa.js.gz",
      "assets/index-ccc.css",
      "assets/roboto-ddd.woff2",
      "index.html",
      "manifest.webmanifest",
    ]),
  ).toEqual([
    "/assets/index-aaa.js",
    "/assets/index-ccc.css",
    "/assets/page-bbb.js",
    "/assets/roboto-ddd.woff2",
  ]);
});

test("el sw.js generado lleva la versión y la lista de assets del build", () => {
  const source = buildServiceWorker({
    version: "20261217-1200-abc1234",
    assets: ["/assets/index-aaa.js"],
  });
  expect(source).toContain('"20261217-1200-abc1234"');
  expect(source).toContain('["/assets/index-aaa.js"]');
  // Otro deploy, otro archivo: el navegador detecta el worker nuevo.
  expect(source).not.toBe(
    buildServiceWorker({ version: "20261218-0900-def5678", assets: ["/assets/index-aaa.js"] }),
  );
});

test("nunca atiende el HTML, la versión del deploy, la API ni otros archivos", async () => {
  const worker = startWorker();
  for (const url of [
    `${ORIGIN}/hallazgos`,
    `${ORIGIN}/`,
    `${ORIGIN}/index.html`,
    `${ORIGIN}/deployment-version.json`,
    `${ORIGIN}/sw.js`,
    `${ORIGIN}/manifest.webmanifest`,
    `${ORIGIN}/images/logo-superior.webp`,
    "https://api.comportarte.com/api/v1/evidences?page=1",
    "https://api.comportarte.com/assets/index-aaa.js",
    `${ORIGIN}/assets/index-aaa.js?v=2`,
    `${ORIGIN}/assets/index-aaa.js.map`,
  ]) {
    expect(await worker.fetchEvent(url), url).toBeUndefined();
  }
  expect(
    await worker.fetchEvent(`${ORIGIN}/assets/index-aaa.js`, { method: "POST", body: "x" }),
  ).toBeUndefined();
  expect(
    await worker.fetchEvent(`${ORIGIN}/assets/index-aaa.js`, { headers: { Range: "bytes=0-1" } }),
  ).toBeUndefined();
});

test("un asset se descarga una vez y después sale de la caché", async () => {
  const worker = startWorker();
  const url = `${ORIGIN}/assets/index-aaa.js`;
  const first = await worker.fetchEvent(url);
  expect(await first!.text()).toBe(`network ${url}`);
  await worker.settle();

  const second = await worker.fetchEvent(url);
  expect(await second!.text()).toBe(`network ${url}`);
  expect(worker.network).toEqual([url]);
  expect([...worker.caches.stores.get(ASSET_CACHE)!.keys()]).toEqual([url]);
});

test("un asset de otra versión (pestaña sin recargar) también se guarda", async () => {
  const worker = startWorker({ assets: ["/assets/index-aaa.js"] });
  const url = `${ORIGIN}/assets/index-nuevo.js`;
  await worker.fetchEvent(url);
  await worker.settle();
  expect(worker.caches.stores.get(ASSET_CACHE)!.has(url)).toBe(true);
});

test("no guarda errores ni el index.html de respaldo", async () => {
  const responses: Record<string, Response> = {
    [`${ORIGIN}/assets/missing-404.js`]: new Response("", { status: 404 }),
    [`${ORIGIN}/assets/error-500.js`]: new Response("", { status: 500 }),
    [`${ORIGIN}/assets/html-fallback.js`]: new Response("<html></html>", {
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
  };
  const worker = startWorker({ respond: (request) => responses[request.url] });
  for (const url of Object.keys(responses)) {
    const response = await worker.fetchEvent(url);
    expect(response!.status, url).toBe(responses[url].status);
  }
  await worker.settle();
  expect(worker.caches.stores.get(ASSET_CACHE)?.size ?? 0).toBe(0);
});

test("si la red falla, el error llega a la página (reintenta importWithRetry)", async () => {
  const worker = startWorker({
    respond: () => {
      throw new TypeError("Failed to fetch");
    },
  });
  await expect(worker.fetchEvent(`${ORIGIN}/assets/index-aaa.js`)).rejects.toThrow(
    "Failed to fetch",
  );
});

test("sin Cache Storage funciona como si no hubiera worker", async () => {
  const caches = fakeCaches();
  caches.api.open = async () => {
    throw new Error("QuotaExceededError");
  };
  const worker = startWorker({ caches });
  const url = `${ORIGIN}/assets/index-aaa.js`;
  expect(await (await worker.fetchEvent(url))!.text()).toBe(`network ${url}`);
});

test("al instalarse se activa sin esperar y al activarse borra lo de otras versiones", async () => {
  const caches = fakeCaches({
    [ASSET_CACHE]: [
      `${ORIGIN}/assets/index-aaa.js`,
      `${ORIGIN}/assets/index-viejo.js`,
      `${ORIGIN}/assets/page-viejo.js`,
    ],
    [`${ASSET_CACHE_PREFIX}assets-v0`]: [`${ORIGIN}/assets/index-aaa.js`],
    "otra-app": [`${ORIGIN}/x.js`],
  });
  const worker = startWorker({ caches, assets: ["/assets/index-aaa.js", "/assets/page-bbb.js"] });

  await worker.dispatch("install");
  expect(worker.state.skipped).toBe(true);

  await worker.dispatch("activate");
  expect(worker.state.claimed).toBe(true);
  expect([...caches.stores.keys()].sort()).toEqual([ASSET_CACHE, "otra-app"].sort());
  // Lo que no cambió entre versiones (mismo hash) se conserva.
  expect([...caches.stores.get(ASSET_CACHE)!.keys()]).toEqual([`${ORIGIN}/assets/index-aaa.js`]);
});

const env = (overrides: Partial<Parameters<typeof shouldRegisterServiceWorker>[0]> = {}) => ({
  mode: "production",
  hostname: "comportarte.com",
  navigator: { userAgent: CHROME_UA, serviceWorker: { register: async () => ({}) } } as never,
  ...overrides,
});

test("solo se registra en producción, en el dominio real y fuera de pruebas", () => {
  expect(shouldRegisterServiceWorker(env())).toBe(true);
  expect(shouldRegisterServiceWorker(env({ mode: "development" }))).toBe(false);
  expect(shouldRegisterServiceWorker(env({ hostname: "localhost" }))).toBe(false);
  expect(shouldRegisterServiceWorker(env({ hostname: "192.168.1.20" }))).toBe(false);
  expect(shouldRegisterServiceWorker(env({ navigator: { userAgent: CHROME_UA } as never }))).toBe(
    false,
  );
  expect(
    shouldRegisterServiceWorker(
      env({
        navigator: {
          userAgent: CHROME_UA,
          webdriver: true,
          serviceWorker: { register: async () => ({}) },
        } as never,
      }),
    ),
  ).toBe(false);
});

test("registra /sw.js sin caché HTTP y un fallo no rompe la app", async () => {
  const calls: unknown[][] = [];
  await registerServiceWorker(
    env({
      navigator: {
        userAgent: CHROME_UA,
        serviceWorker: {
          register: async (...args: unknown[]) => {
            calls.push(args);
            return {} as ServiceWorkerRegistration;
          },
        },
      } as never,
    }),
  );
  expect(calls).toEqual([["/sw.js", { updateViaCache: "none" }]]);

  await expect(
    registerServiceWorker(
      env({
        navigator: {
          userAgent: CHROME_UA,
          serviceWorker: {
            register: async () => {
              throw new Error("SecurityError");
            },
          },
        } as never,
      }),
    ),
  ).resolves.toBeUndefined();
});

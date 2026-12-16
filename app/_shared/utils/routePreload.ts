// Doherty: abrir una pantalla tardaba ~435 ms la mitad de las veces y más de
// 1 s una de cada cuatro (RUM, cambios de ruta), casi todo en descargar su
// código. Se descarga en cuanto hay intención de abrirla (pasar el mouse,
// enfocar o tocar la opción) y, en celular, las de la barra inferior cuando
// el teléfono está libre. Es el mismo módulo que carga la ruta: al navegar ya
// está listo.
import type { ComponentType } from "react";

const pages = import.meta.glob<{ default: ComponentType }>("../../features/**/page.tsx");

/** `/zones/form` → `../../features/zones/form/page.tsx` (igual que el router). */
const loaders = new Map(
  Object.entries(pages).map(([file, load]) => [
    `/${file.replace("../../features/", "").replace("/page.tsx", "")}`,
    load,
  ]),
);

const requested = new Set<string>();

/** Ruta de un enlace interno, sin consulta, ancla ni "/" final. */
export const routePath = (href: string) => href.split(/[?#]/)[0].replace(/(.)\/$/, "$1");

/** Descarga (una vez) el código de la pantalla de `href`, si es una de la app. */
export function preloadRoute(href: string) {
  const path = routePath(href);
  const load = loaders.get(path);
  if (!load || requested.has(path)) return;
  requested.add(path);
  // Si falla (sin señal) se podrá volver a intentar; al navegar, el router
  // reintenta por su cuenta (moduleRetry).
  load().catch(() => requested.delete(path));
}

/** Manejadores para un enlace o botón que lleva a `href`. */
export const preloadOnIntent = (href: string) => {
  const preload = () => preloadRoute(href);
  return { onPointerEnter: preload, onFocus: preload, onTouchStart: preload };
};

export interface NetworkConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Omite descargas anticipadas en segundo plano cuando el usuario pidió ahorrar
 * datos o está en una red móvil muy lenta (2G / slow-2g en planta).
 */
export const shouldSkipIdlePreload = (connection?: NetworkConnectionLike | null) =>
  Boolean(
    connection?.saveData ||
    connection?.effectiveType === "2g" ||
    connection?.effectiveType === "slow-2g",
  );

const browserConnection = (): NetworkConnectionLike | undefined =>
  typeof navigator !== "undefined"
    ? (navigator as Navigator & { connection?: NetworkConnectionLike }).connection
    : undefined;

/** Descarga varias pantallas cuando el navegador está libre. */
export function preloadWhenIdle(hrefs: string[]) {
  if (shouldSkipIdlePreload(browserConnection())) return () => {};
  const run = () => hrefs.forEach(preloadRoute);
  // Safari lo tiene desde hace poco: antes, una espera fija.
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 5_000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = setTimeout(run, 2_000);
  return () => clearTimeout(timer);
}

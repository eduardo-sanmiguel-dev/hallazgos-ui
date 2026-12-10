// Origin awareness: un diálogo crece desde donde se tocó o se hizo clic, no
// desde el centro. Se recuerda el último toque de la página; si es viejo (se
// abrió con teclado o solo, p. ej. "Tu sesión terminó"), crece desde el
// centro.

/** Un toque más viejo que esto no abrió el diálogo (ms). */
export const TAP_MAX_AGE_MS = 1000;
/** De qué tamaño parte el diálogo (crece hasta 1). */
export const DIALOG_START_SCALE = 0.9;
/** `id` de la animación (las pruebas la encuentran por él). */
export const DIALOG_ORIGIN_ANIMATION_ID = "dialog-origin";

export interface TapPoint {
  x: number;
  y: number;
  at: number;
}

let lastTap: TapPoint | null = null;

/** Anota un toque (coordenadas de la ventana). */
export function recordTap(x: number, y: number, at = performance.now()) {
  lastTap = { x, y, at };
}

/** Olvida el último toque (pruebas). */
export function forgetTap() {
  lastTap = null;
}

/**
 * Origen del diálogo que se abre ahora: el punto del toque reciente en
 * coordenadas de la ventana (el contenedor del diálogo la cubre completa),
 * o undefined para crecer desde el centro.
 */
export function dialogOrigin(now = performance.now()): string | undefined {
  if (!lastTap || now - lastTap.at > TAP_MAX_AGE_MS) return undefined;
  return `${Math.round(lastTap.x)}px ${Math.round(lastTap.y)}px`;
}

let listening = false;

/** Escucha los toques de la página (una vez; en captura: antes que cualquier botón). */
export function trackTaps() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pointerdown", (event) => recordTap(event.clientX, event.clientY), {
    capture: true,
    passive: true,
  });
}

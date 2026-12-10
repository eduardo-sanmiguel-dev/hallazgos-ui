// Exageración: un momento que importa (el hallazgo recién creado en la lista,
// el extintor recién escaneado) se marca con un "pop" breve y un destello del
// color de éxito, para que se vea dónde quedó sin buscarlo. Un registro que
// solo cambió, con un destello sin "pop" (highlightChange). Solo en esos
// momentos: si todo rebotara, nada destacaría.

/** `id` de la animación (las pruebas la encuentran por él). */
export const EMPHASIS_ANIMATION_ID = "emphasis";
export const EMPHASIS_DURATION_MS = 900;
/** Cuánto crece en el "pop". */
export const EMPHASIS_SCALE = 1.03;

/**
 * El destello parte del tinte y vuelve al fondo propio del elemento (sin
 * fotograma final: el navegador usa el valor de la página). Con "reducir
 * movimiento", solo el destello, sin crecer.
 */
export function emphasisKeyframes(tint: string, reduceMotion: boolean): Keyframe[] {
  if (reduceMotion) return [{ backgroundColor: tint, offset: 0 }];
  return [
    { backgroundColor: tint, transform: "scale(1)", offset: 0 },
    { transform: `scale(${EMPHASIS_SCALE})`, offset: 0.2 },
    { transform: "scale(1)", offset: 0.55 },
  ];
}

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Enfatiza el elemento; con la pestaña oculta no hay nada que ver. */
export function emphasize(element: Element, tint: string): Animation | null {
  if (document.visibilityState === "hidden") return null;
  return element.animate(emphasisKeyframes(tint, prefersReducedMotion()), {
    id: EMPHASIS_ANIMATION_ID,
    duration: EMPHASIS_DURATION_MS,
    easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  });
}

/** Cuánto dura el destello de un registro que cambió (más que el "pop"). */
export const CHANGE_DURATION_MS = 1600;

/**
 * Registro que cambió (editado, iniciado, cerrado): solo un destello que se
 * sostiene y se desvanece, sin crecer; el "pop" queda para lo recién creado.
 */
export function changeKeyframes(tint: string): Keyframe[] {
  return [
    { backgroundColor: tint, offset: 0 },
    { backgroundColor: tint, offset: 0.35 },
  ];
}

/** Destella un registro que cambió; con la pestaña oculta, nada. */
export function highlightChange(element: Element, tint: string): Animation | null {
  if (document.visibilityState === "hidden") return null;
  return element.animate(changeKeyframes(tint), {
    id: EMPHASIS_ANIMATION_ID,
    duration: CHANGE_DURATION_MS,
    easing: "ease-out",
  });
}

/** Vibración corta de confirmación en celular (donde el navegador la permite). */
export function confirmByVibration() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(40);
  }
}

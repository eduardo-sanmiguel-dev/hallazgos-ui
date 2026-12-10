// Filas o tarjetas nuevas de un listado (otra página, un filtro, una
// búsqueda): entran escalonadas, de arriba abajo, en lugar de cambiar de
// golpe. Más corto que la entrada de pantalla (pageEnter): se repite mucho.

/** Retraso entre un elemento y el siguiente (ms). */
export const ITEM_STAGGER_MS = 35;
/** Duración de la entrada de cada elemento (ms). */
export const ITEM_DURATION_MS = 280;
/** Elementos animados como máximo: el resto aparece sin esperar. */
export const MAX_STAGGERED_ITEMS = 10;

/** `id` de las animaciones (las pruebas que miden esperan a que terminen). */
export const LIST_STAGGER_ANIMATION_ID = "list-stagger";

export const ITEM_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(8px)" },
  { opacity: 1, transform: "none" },
];

/** Lo que se necesita de cada elemento nuevo para decidir si se anima. */
export interface StaggerCandidate<T> {
  element: T;
  /** Bordes respecto a la ventana (getBoundingClientRect). */
  top: number;
  bottom: number;
}

/**
 * Elementos a animar y su retraso: solo los que se ven (los de abajo no se
 * ven entrar; los de alto 0, como un detalle plegado, tampoco), en orden y
 * con tope, para que el listado nunca tarde en quedar listo.
 */
export function planStagger<T>(
  candidates: StaggerCandidate<T>[],
  viewportHeight: number,
): { element: T; delay: number }[] {
  return candidates
    .filter(({ top, bottom }) => bottom > top && bottom > 0 && top < viewportHeight)
    .slice(0, MAX_STAGGERED_ITEMS)
    .map(({ element }, index) => ({ element, delay: index * ITEM_STAGGER_MS }));
}

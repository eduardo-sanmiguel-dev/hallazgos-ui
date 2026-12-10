// Entrada de una pantalla al navegar por el menú: el título sube letra por
// letra y las tarjetas (Paper de MUI) aparecen escalonadas, subiendo y
// desvaneciéndose. Antes la pantalla nueva aparecía de golpe. Sin animaciones
// del navegador, con "reducir movimiento" o con la pestaña oculta, no se anima.

/** Retraso entre una tarjeta y la siguiente (ms). */
export const CARD_STAGGER_MS = 70;
/** Duración de la entrada de cada tarjeta (ms). */
export const CARD_DURATION_MS = 650;
/** Tarjetas animadas como máximo: el resto aparece sin esperar. */
export const MAX_ANIMATED_CARDS = 10;
/** Duración de la subida de cada letra del título (ms). */
export const TITLE_CHAR_DURATION_MS = 700;
/** La última letra del título empieza a subir, como mucho, a este tiempo (ms). */
const TITLE_MAX_SPREAD_MS = 420;
const TITLE_CHAR_STEP_MS = 22;

/** `id` de las animaciones de las tarjetas y nombre de la de las letras. */
export const PAGE_ENTER_ANIMATION_ID = "page-enter";
export const TITLE_CHAR_ANIMATION = "pageTitleCharRise";

export const ENTER_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

export const CARD_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(26px) scale(0.985)" },
  { opacity: 1, transform: "none" },
];

/** Palabras del título, cada una con sus letras (las palabras no se cortan). */
export function splitTitle(title: string): string[][] {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => Array.from(word));
}

/** Retraso por letra: títulos largos van más rápido para durar lo mismo. */
export function titleCharStep(charCount: number): number {
  if (charCount <= 1) return 0;
  return Math.min(TITLE_CHAR_STEP_MS, TITLE_MAX_SPREAD_MS / (charCount - 1));
}

interface MotionEnv {
  document?: Pick<Document, "visibilityState">;
  prefersReducedMotion?: () => boolean;
}

const systemPrefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Desplazamiento suave salvo con "reducir movimiento": ahí es instantáneo.
 * Antes el escáner de extintores y "Volver arriba" se desplazaban suave
 * siempre (y un toque a media marcha podía caer en otro botón).
 */
export const scrollBehavior = (
  prefersReducedMotion: () => boolean = systemPrefersReducedMotion,
): ScrollBehavior => (prefersReducedMotion() ? "auto" : "smooth");

/** Si conviene animar ahora. */
export function canAnimateEnter({
  document: doc = typeof document === "undefined" ? undefined : document,
  prefersReducedMotion = systemPrefersReducedMotion,
}: MotionEnv = {}): boolean {
  return !!doc && doc.visibilityState !== "hidden" && !prefersReducedMotion();
}

/** Lo que se necesita de cada tarjeta para decidir si se anima. */
export interface EnterCandidate<T> {
  element: T;
  /** Borde superior respecto a la ventana (getBoundingClientRect().top). */
  top: number;
  /** Está dentro de otra tarjeta de la pantalla: entra con su contenedora. */
  nested: boolean;
}

/**
 * Tarjetas a animar y el retraso de cada una: solo las de primer nivel y
 * visibles (las de más abajo no se ven entrar), en orden de aparición y con
 * un tope, para que la pantalla nunca tarde en quedar lista.
 *
 * Las que se montan después (la tabla tras los filtros) siguen la fila:
 * `startIndex` son las ya animadas y `elapsed` los ms desde que se cambió de
 * pantalla, para que su turno cuente desde entonces y no desde ahora.
 */
export function planEnter<T>(
  candidates: EnterCandidate<T>[],
  viewportHeight: number,
  startIndex = 0,
  elapsed = 0,
): { element: T; delay: number }[] {
  return candidates
    .filter(({ nested, top }) => !nested && top < viewportHeight)
    .slice(0, Math.max(0, MAX_ANIMATED_CARDS - startIndex))
    .map(({ element }, index) => ({
      element,
      delay: Math.max(0, Math.round((startIndex + index) * CARD_STAGGER_MS - elapsed)),
    }));
}

type Animatable = Pick<Element, "animate">;

/** Anima la entrada de las tarjetas; devuelve cómo cancelarla. */
export function playEnter(plan: { element: Animatable; delay: number }[]): () => void {
  const animations = plan.map(({ element, delay }) =>
    element.animate(CARD_KEYFRAMES, {
      // Las pruebas que miden la pantalla esperan a que terminen.
      id: PAGE_ENTER_ANIMATION_ID,
      duration: CARD_DURATION_MS,
      delay,
      easing: ENTER_EASING,
      // Ocultas desde ya mientras esperan su turno; al terminar no queda
      // ningún estilo (un transform fijo rompería position: sticky).
      fill: "backwards",
    }),
  );
  return () => {
    for (const animation of animations) animation.cancel();
  };
}

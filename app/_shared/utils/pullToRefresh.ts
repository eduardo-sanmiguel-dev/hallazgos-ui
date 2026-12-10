// Jalar para actualizar con rubber banding: arriba de la lista, al jalar hacia
// abajo el contenido baja con resistencia (como una liga: cuanto más se jala,
// menos avanza, sin pasar de un tope) y al soltar regresa. Pasando el umbral,
// soltar actualiza la lista.

/** Lo más que baja el contenido, por mucho que se jale. */
export const PULL_LIMIT_PX = 120;
/** Desde aquí (desplazamiento ya con resistencia), soltar actualiza. */
export const PULL_THRESHOLD_PX = 64;
/** Mientras actualiza, el contenido se queda abajo esta distancia. */
export const PULL_HOLD_PX = 48;
/** Rigidez de la liga: más alto, más fácil de jalar. */
const PULL_RESISTANCE = 0.9;
/** Lo que se mueve el dedo antes de decidir si es jalar o deslizar de lado. */
export const PULL_INTENT_PX = 8;
export const PULL_RETURN_MS = 320;

/**
 * Distancia que baja el contenido para lo que se movió el dedo (la curva de
 * rebote de iOS): casi 1 a 1 al principio, nunca llega al tope.
 */
export const rubberBand = (distance: number, limit = PULL_LIMIT_PX) => {
  if (distance <= 0) return 0;
  return limit * (1 - 1 / ((distance * PULL_RESISTANCE) / limit + 1));
};

export type PullPhase = "idle" | "pull" | "release" | "refreshing";

/** Qué dice el aviso para lo que ya bajó el contenido. */
export const pullPhase = (offset: number, refreshing: boolean): PullPhase => {
  if (refreshing) return "refreshing";
  if (offset <= 0) return "idle";
  return offset >= PULL_THRESHOLD_PX ? "release" : "pull";
};

export const PULL_LABELS: Record<PullPhase, string> = {
  idle: "",
  pull: "Jala para actualizar",
  release: "Suelta para actualizar",
  refreshing: "Actualizando…",
};

/**
 * Al empezar a mover el dedo: es jalar si va hacia abajo y más vertical que
 * horizontal (deslizar de lado, p. ej. los filtros, no cuenta). `null` mientras
 * no se mueva lo suficiente para decidir.
 */
export const pullIntent = (dx: number, dy: number): boolean | null => {
  if (Math.hypot(dx, dy) < PULL_INTENT_PX) return null;
  return dy > 0 && dy > Math.abs(dx);
};

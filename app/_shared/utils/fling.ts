// Fling: un gesto soltado con impulso sigue en su dirección y a su velocidad
// en lugar de detenerse donde se soltó. Lógica pura (unitarias): el hook
// useFlingToDismiss la conecta a los eventos de puntero.

export const FLING_ANIMATION_ID = "fling";

/** Velocidad (px/ms) a partir de la cual soltar ya cuenta como lanzar. */
export const FLING_MIN_VELOCITY = 0.5;
/** Arrastrado más de esta fracción del alto, se descarta aunque se suelte lento. */
export const FLING_DISTANCE_RATIO = 1 / 3;
/** Movimiento mínimo para decidir el eje del gesto (px). */
export const AXIS_SLOP_PX = 10;
/** Solo cuenta la velocidad de los últimos ms del gesto (no la del inicio). */
const VELOCITY_WINDOW_MS = 100;

export interface Sample {
  t: number;
  y: number;
}

/** Eje del gesto: null hasta moverse lo suficiente; vertical si domina. */
export function gestureAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_SLOP_PX) return null;
  return Math.abs(dy) > Math.abs(dx) ? "y" : "x";
}

/** Velocidad vertical (px/ms) de las muestras más recientes. */
export function releaseVelocity(samples: Sample[]): number {
  const last = samples.at(-1);
  if (!last) return 0;
  const first = samples.find(({ t }) => last.t - t <= VELOCITY_WINDOW_MS) ?? last;
  const elapsed = last.t - first.t;
  return elapsed > 0 ? (last.y - first.y) / elapsed : 0;
}

/** Soltar descarta si se lanzó hacia donde se arrastraba o si se llevó lejos. */
export function shouldDismiss(dy: number, velocity: number, size: number): boolean {
  if (Math.abs(dy) >= size * FLING_DISTANCE_RATIO) return true;
  return (
    Math.abs(velocity) >= FLING_MIN_VELOCITY &&
    Math.sign(velocity) === Math.sign(dy) &&
    Math.abs(dy) >= AXIS_SLOP_PX
  );
}

/** Lo que tarda en salir: lo que falta a la velocidad del gesto (acotado). */
export function exitDuration(remaining: number, velocity: number): number {
  const speed = Math.max(Math.abs(velocity), 1.5);
  return Math.round(Math.min(260, Math.max(100, Math.abs(remaining) / speed)));
}

/** Regresar a su lugar: más corto cuanto menos se arrastró. */
export function returnDurationFor(dy: number): number {
  return Math.round(Math.min(240, Math.max(120, Math.abs(dy))));
}

/** El fondo se aclara conforme la foto se aleja (nunca del todo). */
export function dragOpacity(dy: number, size: number): number {
  if (size <= 0) return 1;
  return 1 - Math.min(1, Math.abs(dy) / size) * 0.8;
}

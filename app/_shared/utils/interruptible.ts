// Interruptible motion: si la persona cambia de idea a medio movimiento (el
// guardado termina mientras el botón se encoge, cierra un diálogo que aún
// crece), el movimiento nuevo arranca desde donde va el anterior, no desde
// el principio (antes saltaba al final y de ahí regresaba).

/**
 * Cuánto tarda en regresar: lo que ya había recorrido (`progress`, de 0 a 1)
 * de la duración completa. Sin animación previa, la duración completa.
 */
export function returnDuration(progress: number | null | undefined, full: number): number {
  if (progress == null || Number.isNaN(progress)) return full;
  return Math.round(full * Math.min(1, Math.max(0, progress)));
}

export interface Interrupted {
  /** Valor actual de la propiedad animada (punto de partida del nuevo). */
  from: string;
  /** Cuánto había avanzado la animación interrumpida (0 a 1). */
  progress: number;
}

/**
 * Si `animation` sigue en curso, lee dónde va (`read`, antes de cancelarla)
 * y la cancela. Sin animación en curso, null: el movimiento nuevo es normal.
 */
export function interrupt(
  animation: Animation | null | undefined,
  read: () => string,
): Interrupted | null {
  if (!animation || animation.playState !== "running") return null;
  const progress = animation.effect?.getComputedTiming().progress ?? 1;
  const from = read();
  animation.cancel();
  return { from, progress };
}

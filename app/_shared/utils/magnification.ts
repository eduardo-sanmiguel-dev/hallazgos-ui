// Magnificación del riel del menú (como el Dock): cada ícono crece según lo
// cerca que pasa el cursor, como una lupa que viaja con él. El máximo queda
// bajo el cursor y baja suave (coseno) hasta 1 a `radius` px.

export const MAGNIFICATION = {
  // 22 px → ~35 px bajo el cursor: cabe en el riel sin recortarse.
  maxScale: 1.6,
  radius: 110,
} as const;

/** Escala de un ícono cuyo centro está a `distance` px del cursor. */
export function magnificationScale(
  distance: number,
  { maxScale, radius }: { maxScale: number; radius: number } = MAGNIFICATION,
): number {
  const d = Math.abs(distance);
  if (!Number.isFinite(d) || d >= radius) return 1;
  const closeness = (1 + Math.cos((Math.PI * d) / radius)) / 2;
  return 1 + (maxScale - 1) * closeness;
}

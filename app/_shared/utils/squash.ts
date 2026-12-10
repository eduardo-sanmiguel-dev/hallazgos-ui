// Squash and stretch: al oprimirlo, el control se aplasta un poco (más ancho y
// más bajo, como algo blando bajo el dedo) y al soltarlo rebota: se estira de
// más un instante y vuelve a su forma. Solo CSS (`:active` + transición): si
// se suelta a medio gesto, regresa desde donde esté. Con "reducir movimiento"
// no se deforma.

/** Forma al oprimir: ~6 % más ancho y 8 % más bajo. */
export const SQUASH_SCALE = { x: 1.06, y: 0.92 } as const;
/** Bajada rápida: responde al toque al instante. */
export const SQUASH_PRESS_MS = 90;
/** Regreso con rebote (pasa de 1 y vuelve): el "stretch". */
export const SQUASH_RELEASE_MS = 320;
export const SQUASH_RELEASE_EASING = "cubic-bezier(0.34, 1.8, 0.64, 1)";

export const squashTransform = `scale(${SQUASH_SCALE.x}, ${SQUASH_SCALE.y})`;

/**
 * Estilos para el `sx` del control. `base` es la transición que ya tiene (de
 * `theme.transitions.create`), para no perder la de su color o sombra.
 */
export const squashOnPress = (base?: string) => {
  const withBase = (transform: string) => (base ? `${base}, ${transform}` : transform);
  return {
    transition: withBase(`transform ${SQUASH_RELEASE_MS}ms ${SQUASH_RELEASE_EASING}`),
    "&:active": {
      transform: squashTransform,
      transition: withBase(`transform ${SQUASH_PRESS_MS}ms ease-out`),
      // Por encima de sus vecinos (botones unidos en grupo).
      zIndex: 1,
    },
    "@media (prefers-reduced-motion: reduce)": {
      "&:active": { transform: "none" },
    },
  } as const;
};

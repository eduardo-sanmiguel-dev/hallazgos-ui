// Morph: el botón que se oprime se convierte en el indicador de carga. Se
// recorta (clip-path) hasta un círculo de su alto, centrado, con el indicador
// de MUI al centro; al terminar vuelve a su forma. El botón conserva su
// lugar: lo de alrededor no se mueve. Solo se anima el recorte.

export const BUTTON_MORPH_MS = 220;
/** `id` de la animación (las pruebas la encuentran por él). */
export const BUTTON_MORPH_ANIMATION_ID = "button-morph";
/** Margen del recorte completo: deja ver el anillo de foco (outline-offset 2). */
const FOCUS_RING_PX = 4;

/** Recorte del botón completo (sin cortar el anillo de foco). */
export const fullClip = (radius: string) => `inset(-${FOCUS_RING_PX}px round ${radius})`;

/** Recorte en círculo del alto del botón, al centro. */
export const circleClip = (height: number) => {
  const half = height / 2;
  return `inset(0px calc(50% - ${half}px) round ${half}px)`;
};

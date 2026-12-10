// Anticipation: las fotos del visor se pasan deslizando, pero nada lo decía.
// La primera vez (por dispositivo) que se abre con varias fotos en pantalla
// táctil, la tira se asoma hacia la foto vecina y regresa: se ve el borde de
// la siguiente y se entiende que hay más.

export const PHOTO_PEEK_KEY = "hallazgos:visor-fotos-asomo";
/** `id` de la animación (las pruebas la encuentran por él). */
export const PHOTO_PEEK_ANIMATION_ID = "photo-peek";
/** Cuánto se asoma la foto vecina. */
export const PHOTO_PEEK_PX = 40;
export const PHOTO_PEEK_MS = 900;
/** Primero termina de abrir el visor (la foto crece desde su miniatura). */
export const PHOTO_PEEK_DELAY_MS = 600;

export const hasSeenPhotoPeek = (): boolean => {
  try {
    return localStorage.getItem(PHOTO_PEEK_KEY) === "1";
  } catch {
    // Sin almacenamiento, mejor no repetirlo en cada apertura.
    return true;
  }
};

export const markPhotoPeekSeen = () => {
  try {
    localStorage.setItem(PHOTO_PEEK_KEY, "1");
  } catch {
    // Sin almacenamiento: no pasa nada.
  }
};

export const shouldPeek = ({
  photos,
  touch,
  reduceMotion,
  seen,
}: {
  photos: number;
  touch: boolean;
  reduceMotion: boolean;
  seen: boolean;
}) => photos > 1 && touch && !reduceMotion && !seen;

/** Hacia la siguiente (izquierda, -1) salvo en la última: hacia la anterior. */
export const peekDirection = (index: number, count: number) => (index >= count - 1 ? 1 : -1);

/** Se asoma rápido y regresa más despacio, como un resorte. */
export const peekKeyframes = (direction: number): Keyframe[] => [
  { transform: "translateX(0)", easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
  {
    transform: `translateX(${direction * PHOTO_PEEK_PX}px)`,
    offset: 0.35,
    easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  },
  { transform: "translateX(0)" },
];

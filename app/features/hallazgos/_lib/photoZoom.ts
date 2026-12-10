// Zoom del visor de fotos con mouse (escritorio): un clic sobre la foto la
// amplía en ese punto y otro la regresa; la rueda acerca y aleja; mientras
// está ampliada, la foto sigue al cursor (el punto bajo el cursor es el centro
// del zoom). En pantalla táctil se usa el pellizco del navegador.

export const ZOOM_MIN = 1;
/** Un clic sobre la foto la amplía a 250 %. */
export const ZOOM_CLICK = 2.5;
export const ZOOM_MAX = 5;
/** Cada paso del teclado (+ / -) o de los botones. */
export const ZOOM_STEP = 1.5;
/** Por debajo de esto se da por regresada a su tamaño (sin quedarse en 103 %). */
const SNAP_TO_FIT = 1.05;
/** Qué tanto cambia el zoom por cada píxel de la rueda. */
const WHEEL_SENSITIVITY = 0.0015;

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point, Size {}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const fit = (scale: number) => (scale < SNAP_TO_FIT ? ZOOM_MIN : clamp(scale, ZOOM_MIN, ZOOM_MAX));

/**
 * Dónde queda la foto dentro de su caja con `object-fit: contain`: lo demás
 * son las franjas negras, donde la lupa no aparece.
 */
export function containedRect(box: Size, natural: Size): Rect {
  if (!box.width || !box.height || !natural.width || !natural.height)
    return { x: 0, y: 0, width: 0, height: 0 };
  const scale = Math.min(box.width / natural.width, box.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height };
}

export const isInside = (point: Point, rect: Rect) =>
  rect.width > 0 &&
  point.x >= rect.x &&
  point.x <= rect.x + rect.width &&
  point.y >= rect.y &&
  point.y <= rect.y + rect.height;

/** Centro del zoom: el punto bajo el cursor, sin salirse de la foto. */
export const zoomOrigin = (point: Point, rect: Rect): Point => ({
  x: clamp(point.x, rect.x, rect.x + rect.width),
  y: clamp(point.y, rect.y, rect.y + rect.height),
});

/** Zoom tras un giro de la rueda (hacia arriba acerca). */
export const wheelZoom = (scale: number, deltaY: number) =>
  fit(scale * Math.exp(-deltaY * WHEEL_SENSITIVITY));

/** Un paso del teclado o de los botones: `1` acerca, `-1` aleja. */
export const stepZoom = (scale: number, direction: 1 | -1) =>
  fit(direction > 0 ? scale * ZOOM_STEP : scale / ZOOM_STEP);

export const zoomPercent = (scale: number) => `${Math.round(scale * 100)} %`;

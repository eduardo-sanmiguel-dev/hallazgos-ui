// Firma que se guarda: recortada al trazo, transparente y de 600 × 200 px como
// máximo. El lienzo trabaja a la densidad de la pantalla (en un celular 3x una
// firma horizontal pesaba ~100 KB, el límite del API) y con fondo blanco
// tapaba los bordes de la celda en el formato de Excel. El fondo blanco se
// pone solo al mostrarla.
export const SIGNATURE_MAX_WIDTH = 600;
export const SIGNATURE_MAX_HEIGHT = 200;
// Margen transparente alrededor del trazo para no cortar las orillas.
export const SIGNATURE_MARGIN = 8;
// Grosor máximo del trazo (px de pantalla): el lienzo lo usa y el recorte lo
// suma alrededor de los puntos para no cortar la tinta.
export const SIGNATURE_PEN_MAX_WIDTH = 3.5;

/** Medidas de salida: el trazo reducido (nunca ampliado) más el margen. */
export const signatureOutputSize = (width: number, height: number) => {
  const scale = Math.min(
    1,
    (SIGNATURE_MAX_WIDTH - 2 * SIGNATURE_MARGIN) / width,
    (SIGNATURE_MAX_HEIGHT - 2 * SIGNATURE_MARGIN) / height,
  );
  const inkWidth = Math.max(1, Math.round(width * scale));
  const inkHeight = Math.max(1, Math.round(height * scale));
  return {
    inkWidth,
    inkHeight,
    width: inkWidth + 2 * SIGNATURE_MARGIN,
    height: inkHeight + 2 * SIGNATURE_MARGIN,
  };
};

/**
 * Trazos como los devuelve signature_pad 2 (toData): un arreglo de puntos por
 * trazo, en px de pantalla.
 */
export type SignatureStrokes = ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;

/**
 * Límites del trazo (en px del lienzo) a partir de sus puntos, más el grosor
 * del trazo. Antes se leían y recorrían todos los píxeles del lienzo (más de
 * un millón en una tablet): "Guardar firma" tardaba ~0.3–0.8 s en equipos
 * lentos (RUM, INP). null si no hay puntos.
 */
export const signatureStrokeBounds = (
  strokes: SignatureStrokes,
  ratio: number,
  canvasWidth: number,
  canvasHeight: number,
  penWidth = SIGNATURE_PEN_MAX_WIDTH,
) => {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const points of strokes) {
    for (const { x, y } of points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (minX === Infinity) return null;
  const left = Math.max(0, Math.floor((minX - penWidth) * ratio));
  const top = Math.max(0, Math.floor((minY - penWidth) * ratio));
  const right = Math.min(canvasWidth, Math.ceil((maxX + penWidth) * ratio));
  const bottom = Math.min(canvasHeight, Math.ceil((maxY + penWidth) * ratio));
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
};

/**
 * Límites del trazo leyendo los píxeles: respaldo cuando no hay puntos. No
 * depende del módulo CommonJS trim-canvas.
 */
export const signatureInkBounds = (pixels: Uint8ClampedArray, width: number, height: number) => {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
};

const pixelInkBounds = (canvas: HTMLCanvasElement) => {
  const source = canvas.getContext("2d");
  if (!source) return null;
  const pixels = source.getImageData(0, 0, canvas.width, canvas.height).data;
  return signatureInkBounds(pixels, canvas.width, canvas.height);
};

/**
 * PNG recortado, transparente y reducido a partir del lienzo original. Con
 * los trazos, el recorte sale de sus puntos (sin leer el lienzo).
 */
export const exportSignature = (canvas: HTMLCanvasElement, strokes?: SignatureStrokes) => {
  const displayWidth = canvas.getBoundingClientRect().width;
  const strokeBounds = strokes?.length
    ? signatureStrokeBounds(
        strokes,
        displayWidth ? canvas.width / displayWidth : 1,
        canvas.width,
        canvas.height,
      )
    : null;
  const bounds = strokeBounds ?? pixelInkBounds(canvas);
  if (!bounds) return canvas.toDataURL("image/png");
  const size = signatureOutputSize(bounds.width, bounds.height);
  const output = document.createElement("canvas");
  output.width = size.width;
  output.height = size.height;
  const context = output.getContext("2d");
  if (!context) return canvas.toDataURL("image/png");
  context.imageSmoothingQuality = "high";
  context.drawImage(
    canvas,
    bounds.left,
    bounds.top,
    bounds.width,
    bounds.height,
    SIGNATURE_MARGIN,
    SIGNATURE_MARGIN,
    size.inkWidth,
    size.inkHeight,
  );
  return output.toDataURL("image/png");
};

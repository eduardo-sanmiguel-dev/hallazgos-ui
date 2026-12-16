/**
 * Lectura del QR del extintor desde el video de la cámara.
 *
 * Antes se decodificaba con jsQR cada cuadro (requestAnimationFrame) y a la
 * resolución completa de la cámara, en el hilo principal: RUM registraba
 * cientos de tareas largas por sesión en tablets mientras el escáner estaba
 * abierto. Ahora:
 *  - BarcodeDetector del navegador si lee QR (Android, ChromeOS, macOS): nativo
 *    y fuera del hilo de JavaScript;
 *  - si no, jsQR sobre la imagen reducida (lado mayor ≤ QR_MAX_SIDE);
 *  - y un intento cada QR_SCAN_INTERVAL_MS, no en cada cuadro.
 */

/** Pausa entre intentos de lectura: ~5 por segundo basta para apuntar y leer. */
export const QR_SCAN_INTERVAL_MS = 200;

/** Lado mayor de la imagen que lee jsQR (un QR a la mano sigue siendo legible). */
export const QR_MAX_SIDE = 640;

/** Tamaño reducido proporcionalmente para que el lado mayor no pase de `max`. */
export const scaleToMaxSide = (width: number, height: number, max = QR_MAX_SIDE) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

const nativeQrDetector = async () => {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const formats = await Detector.getSupportedFormats();
    return formats.includes("qr_code") ? new Detector({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
};

const jsQrReader = async (): Promise<QrReader> => {
  // Se carga solo cuando el navegador no tiene BarcodeDetector nativo (p. ej. iOS/Firefox).
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });

  return async (video) => {
    if (!context || !video.videoWidth || !video.videoHeight) return null;
    const { width, height } = scaleToMaxSide(video.videoWidth, video.videoHeight);
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data || null;
  };
};

/**
 * Lector para una sesión del escáner. Un error al leer un cuadro (video aún
 * sin imagen, detector ocupado) cuenta como "sin QR": se sigue intentando.
 */
export const createQrReader = async (): Promise<QrReader> => {
  const detector = await nativeQrDetector();
  const read: QrReader = detector
    ? async (video) => (await detector.detect(video))[0]?.rawValue || null
    : await jsQrReader();

  return async (video) => {
    try {
      return await read(video);
    } catch {
      return null;
    }
  };
};

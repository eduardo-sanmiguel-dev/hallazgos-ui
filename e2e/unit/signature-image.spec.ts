import { describe, expect, test } from "vite-plus/test";
import {
  SIGNATURE_PEN_MAX_WIDTH,
  signatureInkBounds,
  signatureOutputSize,
  signatureStrokeBounds,
} from "../../app/features/epp/_lib/signatureImage";

describe("Firma: recorte independiente del empaquetador", () => {
  test("un lienzo vacío no tiene límites de trazo", () => {
    expect(signatureInkBounds(new Uint8ClampedArray(4 * 3 * 4), 4, 3)).toBeNull();
  });
  test("incluye píxeles semitransparentes y los bordes inferior y derecho", () => {
    const pixels = new Uint8ClampedArray(4 * 3 * 4);
    pixels[(1 * 4 + 2) * 4 + 3] = 1;
    pixels[(2 * 4 + 3) * 4 + 3] = 255;
    expect(signatureInkBounds(pixels, 4, 3)).toEqual({ left: 2, top: 1, width: 2, height: 2 });
  });
  test("reduce firmas de alta densidad y conserva el margen transparente", () => {
    expect(signatureOutputSize(1800, 600)).toEqual({
      inkWidth: 552,
      inkHeight: 184,
      width: 568,
      height: 200,
    });
    expect(signatureOutputSize(1, 1)).toEqual({ inkWidth: 1, inkHeight: 1, width: 17, height: 17 });
  });
  // Antes se leían y recorrían todos los píxeles del lienzo (0.3–0.8 s en
  // una tablet al tocar "Guardar firma"); ahora salen de los puntos.
  test("con los puntos del trazo, a la densidad del lienzo y con el grosor de la pluma", () => {
    const strokes = [
      [{ x: 10, y: 20 }],
      [
        { x: 30, y: 5 },
        { x: 50, y: 25 },
      ],
    ];
    expect(signatureStrokeBounds(strokes, 2, 1000, 400, 2)).toEqual({
      left: 16,
      top: 6,
      width: 88,
      height: 48,
    });
    expect(SIGNATURE_PEN_MAX_WIDTH).toBe(3.5);
  });
  test("no se sale del lienzo y sin puntos no hay límites", () => {
    expect(signatureStrokeBounds([[{ x: 0, y: 0 }]], 1, 4, 3)).toEqual({
      left: 0,
      top: 0,
      width: 4,
      height: 3,
    });
    expect(signatureStrokeBounds([], 2, 100, 100)).toBeNull();
    expect(signatureStrokeBounds([[]], 2, 100, 100)).toBeNull();
  });
});

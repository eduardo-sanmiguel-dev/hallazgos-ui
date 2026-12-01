import { describe, expect, test } from "vite-plus/test";

import { MAGNIFICATION, magnificationScale } from "../../app/_shared/utils/magnification";

// Riel del menú: los íconos crecen según lo cerca que pasa el cursor.

describe("Magnificación del menú", () => {
  test("bajo el cursor, el máximo", () => {
    expect(magnificationScale(0)).toBe(MAGNIFICATION.maxScale);
  });

  test("desde el radio y más lejos, tamaño normal", () => {
    expect(magnificationScale(MAGNIFICATION.radius)).toBe(1);
    expect(magnificationScale(MAGNIFICATION.radius * 3)).toBe(1);
    expect(magnificationScale(Number.POSITIVE_INFINITY)).toBe(1);
    expect(magnificationScale(Number.NaN)).toBe(1);
  });

  test("igual arriba que abajo del cursor", () => {
    expect(magnificationScale(-40)).toBe(magnificationScale(40));
  });

  test("baja suave y siempre hacia 1 al alejarse", () => {
    const scales = [0, 20, 40, 60, 80, 100, MAGNIFICATION.radius].map((d) => magnificationScale(d));
    for (let i = 1; i < scales.length; i++) {
      expect(scales[i]).toBeLessThan(scales[i - 1]);
    }
    // Curva coseno: a la mitad del radio, a la mitad del crecimiento.
    expect(magnificationScale(MAGNIFICATION.radius / 2)).toBeCloseTo(
      1 + (MAGNIFICATION.maxScale - 1) / 2,
      10,
    );
  });

  test("acepta otro máximo y radio", () => {
    expect(magnificationScale(0, { maxScale: 2, radius: 50 })).toBe(2);
    expect(magnificationScale(50, { maxScale: 2, radius: 50 })).toBe(1);
  });
});

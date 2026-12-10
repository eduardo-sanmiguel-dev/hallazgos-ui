import { expect, test } from "vite-plus/test";

import {
  containedRect,
  isInside,
  stepZoom,
  wheelZoom,
  ZOOM_MAX,
  zoomOrigin,
  zoomPercent,
} from "../../app/features/hallazgos/_lib/photoZoom";

// Zoom del visor de fotos con mouse: lupa solo sobre la foto, centrado en el
// cursor y con límites.

test("la foto vertical en una caja ancha deja franjas a los lados", () => {
  // 600×1200 en una caja de 1600×900: alto completo, centrada.
  expect(containedRect({ width: 1600, height: 900 }, { width: 600, height: 1200 })).toEqual({
    x: 575,
    y: 0,
    width: 450,
    height: 900,
  });
  // Horizontal en caja alta: franjas arriba y abajo.
  expect(containedRect({ width: 400, height: 800 }, { width: 800, height: 400 })).toEqual({
    x: 0,
    y: 300,
    width: 400,
    height: 200,
  });
});

test("sin medidas (la foto no ha llegado) no hay foto donde apuntar", () => {
  const empty = containedRect({ width: 1600, height: 900 }, { width: 0, height: 0 });
  expect(empty.width).toBe(0);
  expect(isInside({ x: 0, y: 0 }, empty)).toBe(false);
});

test("la lupa aparece sobre la foto y no en las franjas negras", () => {
  const rect = { x: 575, y: 0, width: 450, height: 900 };
  expect(isInside({ x: 800, y: 450 }, rect)).toBe(true);
  expect(isInside({ x: 575, y: 0 }, rect)).toBe(true);
  expect(isInside({ x: 100, y: 450 }, rect)).toBe(false);
  expect(isInside({ x: 1500, y: 450 }, rect)).toBe(false);
});

test("el centro del zoom es el cursor, sin salirse de la foto", () => {
  const rect = { x: 575, y: 0, width: 450, height: 900 };
  expect(zoomOrigin({ x: 700, y: 300 }, rect)).toEqual({ x: 700, y: 300 });
  // En la franja: el borde más cercano de la foto.
  expect(zoomOrigin({ x: 100, y: 950 }, rect)).toEqual({ x: 575, y: 900 });
});

test("la rueda hacia arriba acerca y hacia abajo aleja, con límites", () => {
  expect(wheelZoom(1, -100)).toBeGreaterThan(1);
  expect(wheelZoom(2, 100)).toBeLessThan(2);
  expect(wheelZoom(1, 500)).toBe(1);
  expect(wheelZoom(4.9, -1000)).toBe(ZOOM_MAX);
  // Casi completa: se da por completa (sin quedarse en 103 %).
  expect(wheelZoom(1.1, 50)).toBe(1);
});

test("los pasos de + y - multiplican y regresan a completa", () => {
  expect(stepZoom(1, 1)).toBe(1.5);
  expect(stepZoom(1.5, -1)).toBe(1);
  expect(stepZoom(1, -1)).toBe(1);
  expect(stepZoom(4, 1)).toBe(ZOOM_MAX);
});

test("el porcentaje se redondea", () => {
  expect(zoomPercent(1)).toBe("100 %");
  expect(zoomPercent(2.25)).toBe("225 %");
  expect(zoomPercent(1.234)).toBe("123 %");
});

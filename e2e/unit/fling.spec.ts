import { describe, expect, test } from "vite-plus/test";

import {
  dragOpacity,
  exitDuration,
  gestureAxis,
  releaseVelocity,
  returnDurationFor,
  shouldDismiss,
} from "../../app/_shared/utils/fling";

// Fling: lo que se suelta con impulso sigue a la velocidad del gesto.

describe("Eje del gesto", () => {
  test("sin moverse lo suficiente no se decide; luego domina el mayor", () => {
    expect(gestureAxis(3, 6)).toBeNull();
    expect(gestureAxis(4, 30)).toBe("y");
    expect(gestureAxis(-30, 12)).toBe("x");
    expect(gestureAxis(10, 10)).toBe("x");
  });
});

describe("Velocidad al soltar", () => {
  test("cuenta solo los últimos 100 ms (no el arranque lento)", () => {
    const samples = [
      { t: 0, y: 0 },
      { t: 400, y: 10 },
      { t: 450, y: 60 },
      { t: 500, y: 110 },
    ];
    expect(releaseVelocity(samples)).toBe(1);
  });

  test("hacia arriba es negativa; sin muestras o sin tiempo, cero", () => {
    expect(
      releaseVelocity([
        { t: 0, y: 100 },
        { t: 50, y: 50 },
      ]),
    ).toBe(-1);
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ t: 5, y: 1 }])).toBe(0);
  });
});

describe("Soltar: descartar o regresar", () => {
  const size = 900;

  test("lanzada con impulso hacia donde se arrastraba, aunque sea corto", () => {
    expect(shouldDismiss(60, 0.8, size)).toBe(true);
    expect(shouldDismiss(-60, -0.8, size)).toBe(true);
  });

  test("lenta y corta, o lanzada en contra, regresa", () => {
    expect(shouldDismiss(60, 0.1, size)).toBe(false);
    expect(shouldDismiss(60, -0.9, size)).toBe(false);
    expect(shouldDismiss(4, 2, size)).toBe(false);
  });

  test("llevada más de un tercio, se descarta aunque se suelte quieta", () => {
    expect(shouldDismiss(300, 0, size)).toBe(true);
    expect(shouldDismiss(-299, 0, size)).toBe(false);
  });
});

describe("Duraciones y fondo", () => {
  test("sale a la velocidad del gesto, acotada", () => {
    expect(exitDuration(600, 3)).toBe(200);
    expect(exitDuration(-600, -3)).toBe(200);
    expect(exitDuration(900, 0.1)).toBe(260);
    expect(exitDuration(50, 5)).toBe(100);
  });

  test("regresa en proporción a lo arrastrado", () => {
    expect(returnDurationFor(40)).toBe(120);
    expect(returnDurationFor(-180)).toBe(180);
    expect(returnDurationFor(800)).toBe(240);
  });

  test("el fondo se aclara al alejarse, sin desaparecer", () => {
    expect(dragOpacity(0, 900)).toBe(1);
    expect(dragOpacity(450, 900)).toBeCloseTo(0.6);
    expect(dragOpacity(-2000, 900)).toBeCloseTo(0.2);
    expect(dragOpacity(100, 0)).toBe(1);
  });
});

import { describe, expect, test } from "vite-plus/test";

import {
  PULL_LIMIT_PX,
  PULL_THRESHOLD_PX,
  pullIntent,
  pullPhase,
  rubberBand,
} from "../../app/_shared/utils/pullToRefresh";

// Jalar para actualizar: la liga (resistencia), el umbral y la intención.

describe("rubberBand", () => {
  test("sin jalar no baja", () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(-40)).toBe(0);
  });

  test("al principio casi sigue al dedo; después cada vez menos", () => {
    expect(rubberBand(10)).toBeGreaterThan(8);
    const first = rubberBand(100);
    const second = rubberBand(200) - first;
    expect(second).toBeLessThan(first);
  });

  test("nunca llega al tope, por mucho que se jale", () => {
    expect(rubberBand(5000)).toBeLessThan(PULL_LIMIT_PX);
    expect(rubberBand(5000)).toBeGreaterThan(PULL_LIMIT_PX * 0.95);
  });

  test("el umbral pide un jalón deliberado (unos 150 px de dedo)", () => {
    expect(rubberBand(120)).toBeLessThan(PULL_THRESHOLD_PX);
    expect(rubberBand(160)).toBeGreaterThanOrEqual(PULL_THRESHOLD_PX);
  });
});

describe("pullPhase", () => {
  test("de reposo a jalar, a soltar y a actualizando", () => {
    expect(pullPhase(0, false)).toBe("idle");
    expect(pullPhase(10, false)).toBe("pull");
    expect(pullPhase(PULL_THRESHOLD_PX, false)).toBe("release");
    expect(pullPhase(0, true)).toBe("refreshing");
  });
});

describe("pullIntent", () => {
  test("espera a que el dedo se mueva lo suficiente", () => {
    expect(pullIntent(2, 3)).toBeNull();
  });

  test("hacia abajo y más vertical que horizontal es jalar", () => {
    expect(pullIntent(3, 20)).toBe(true);
  });

  test("de lado o hacia arriba no", () => {
    expect(pullIntent(30, 10)).toBe(false);
    expect(pullIntent(0, -20)).toBe(false);
  });
});

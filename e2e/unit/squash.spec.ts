import { describe, expect, test } from "vite-plus/test";

import {
  SQUASH_PRESS_MS,
  SQUASH_RELEASE_EASING,
  SQUASH_RELEASE_MS,
  squashOnPress,
} from "../../app/_shared/utils/squash";

// Squash and stretch: estilos del control al oprimirlo y al soltarlo.

describe("squashOnPress", () => {
  test("oprimido: más ancho y más bajo, por encima de sus vecinos", () => {
    const sx = squashOnPress();
    expect(sx["&:active"].transform).toBe("scale(1.06, 0.92)");
    expect(sx["&:active"].zIndex).toBe(1);
  });

  test("baja rápido y regresa con rebote (la curva pasa de 1)", () => {
    const sx = squashOnPress();
    expect(sx["&:active"].transition).toBe(`transform ${SQUASH_PRESS_MS}ms ease-out`);
    expect(sx.transition).toBe(`transform ${SQUASH_RELEASE_MS}ms ${SQUASH_RELEASE_EASING}`);
    expect(SQUASH_PRESS_MS).toBeLessThan(SQUASH_RELEASE_MS);
    const [, y1] = SQUASH_RELEASE_EASING.match(/[\d.]+/g)!.map(Number);
    expect(y1).toBeGreaterThan(1);
  });

  test("conserva la transición que ya tenía el control", () => {
    const sx = squashOnPress("background-color 250ms ease");
    expect(sx.transition).toBe(
      `background-color 250ms ease, transform ${SQUASH_RELEASE_MS}ms ${SQUASH_RELEASE_EASING}`,
    );
    expect(sx["&:active"].transition).toBe(
      `background-color 250ms ease, transform ${SQUASH_PRESS_MS}ms ease-out`,
    );
  });

  test("con 'reducir movimiento' no se deforma", () => {
    expect(squashOnPress()["@media (prefers-reduced-motion: reduce)"]["&:active"].transform).toBe(
      "none",
    );
  });
});

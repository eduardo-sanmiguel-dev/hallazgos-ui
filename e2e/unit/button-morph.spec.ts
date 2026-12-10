import { describe, expect, test } from "vite-plus/test";

import { circleClip, fullClip } from "../../app/_shared/utils/buttonMorph";

// Morph del botón: recortes de inicio y fin (interpolables entre sí: los dos
// son inset con esquinas redondeadas).

describe("recortes del botón", () => {
  test("completo deja ver el anillo de foco", () => {
    expect(fullClip("8px")).toBe("inset(-4px round 8px)");
  });

  test("en círculo: su alto, al centro", () => {
    expect(circleClip(48)).toBe("inset(0px calc(50% - 24px) round 24px)");
    expect(circleClip(44)).toBe("inset(0px calc(50% - 22px) round 22px)");
  });
});

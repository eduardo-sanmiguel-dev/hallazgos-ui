import { describe, expect, test, vi } from "vite-plus/test";

import { interrupt, returnDuration } from "../../app/_shared/utils/interruptible";

// Interruptible motion: lo que se interrumpe regresa desde donde va, en lo
// que ya había recorrido.

describe("returnDuration", () => {
  test("lo que ya había recorrido de la duración completa", () => {
    expect(returnDuration(0.5, 220)).toBe(110);
    expect(returnDuration(0.25, 195)).toBe(49);
  });

  test("sin animación previa, la duración completa; fuera de rango, se acota", () => {
    expect(returnDuration(undefined, 220)).toBe(220);
    expect(returnDuration(null, 220)).toBe(220);
    expect(returnDuration(Number.NaN, 220)).toBe(220);
    expect(returnDuration(1.4, 220)).toBe(220);
    expect(returnDuration(-0.2, 220)).toBe(0);
  });
});

const fakeAnimation = (playState: AnimationPlayState, progress: number | null) =>
  ({
    playState,
    effect: { getComputedTiming: () => ({ progress }) },
    cancel: vi.fn(),
  }) as unknown as Animation & { cancel: ReturnType<typeof vi.fn> };

describe("interrupt", () => {
  test("en curso: lee dónde va antes de cancelarla", () => {
    const animation = fakeAnimation("running", 0.4);
    const order: string[] = [];
    animation.cancel.mockImplementation(() => order.push("cancel"));
    const taken = interrupt(animation, () => {
      order.push("read");
      return "scale(0.95)";
    });
    expect(taken).toEqual({ from: "scale(0.95)", progress: 0.4 });
    expect(order).toEqual(["read", "cancel"]);
  });

  test("terminada, pausada o sin animación: no hay nada que interrumpir", () => {
    const read = vi.fn(() => "x");
    const finished = fakeAnimation("finished", 1);
    expect(interrupt(finished, read)).toBeNull();
    expect(finished.cancel).not.toHaveBeenCalled();
    expect(interrupt(fakeAnimation("paused", 0.5), read)).toBeNull();
    expect(interrupt(null, read)).toBeNull();
    expect(interrupt(undefined, read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});

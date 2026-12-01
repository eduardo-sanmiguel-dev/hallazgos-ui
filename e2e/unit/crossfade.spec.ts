import { describe, expect, test } from "vite-plus/test";

import { canCrossfade, crossfade } from "../../app/_shared/utils/crossfade";

// Cambio de pestaña con crossfade (View Transitions) y sus casos sin efecto.

const fakeDocument = (
  ready: Promise<unknown> = Promise.resolve(),
  visibilityState: DocumentVisibilityState = "visible",
) => {
  const calls: string[] = [];
  return {
    calls,
    doc: {
      visibilityState,
      startViewTransition: (update: () => void) => {
        calls.push("start");
        update();
        calls.push("captured");
        return { ready };
      },
    },
  };
};

describe("Crossfade al cambiar de pestaña", () => {
  test("con soporte, aplica el cambio dentro de la transición", () => {
    const { calls, doc } = fakeDocument();
    crossfade(() => calls.push("update"), { document: doc, prefersReducedMotion: () => false });
    expect(calls).toEqual(["start", "update", "captured"]);
  });

  test("sin soporte del navegador, cambia de inmediato", () => {
    const calls: string[] = [];
    crossfade(() => calls.push("update"), {
      document: { visibilityState: "visible" },
      prefersReducedMotion: () => false,
    });
    expect(calls).toEqual(["update"]);
  });

  test("con 'reducir movimiento', cambia de inmediato y sin transición", () => {
    const { calls, doc } = fakeDocument();
    crossfade(() => calls.push("update"), { document: doc, prefersReducedMotion: () => true });
    expect(calls).toEqual(["update"]);
  });

  test("con la pestaña del navegador oculta, cambia de inmediato", () => {
    const { calls, doc } = fakeDocument(Promise.resolve(), "hidden");
    crossfade(() => calls.push("update"), { document: doc, prefersReducedMotion: () => false });
    expect(calls).toEqual(["update"]);
  });

  test("una transición interrumpida no deja un rechazo sin manejar", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      const skipped = Promise.reject(new DOMException("Transition was skipped", "AbortError"));
      const { calls, doc } = fakeDocument(skipped);
      crossfade(() => calls.push("update"), { document: doc, prefersReducedMotion: () => false });
      expect(calls).toContain("update");
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  test("canCrossfade decide si las navegaciones entre rutas usan la transición", () => {
    const { doc } = fakeDocument();
    expect(canCrossfade({ document: doc, prefersReducedMotion: () => false })).toBe(true);
    expect(canCrossfade({ document: doc, prefersReducedMotion: () => true })).toBe(false);
    expect(
      canCrossfade({
        document: fakeDocument(Promise.resolve(), "hidden").doc,
        prefersReducedMotion: () => false,
      }),
    ).toBe(false);
    expect(
      canCrossfade({ document: { visibilityState: "visible" }, prefersReducedMotion: () => false }),
    ).toBe(false);
    // Fuera del navegador (sin document ni matchMedia).
    expect(canCrossfade()).toBe(false);
  });

  test("sin document (fuera del navegador), solo aplica el cambio", () => {
    const calls: string[] = [];
    crossfade(() => calls.push("update"));
    expect(calls).toEqual(["update"]);
  });
});

import { describe, expect, test, vi } from "vite-plus/test";

import {
  canCrossfade,
  createClickRescue,
  crossfade,
  installClickRescue,
} from "../../app/_shared/utils/crossfade";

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

// Interruptible motion: un toque a medio fundido no se pierde.

type Listener = (event: Record<string, unknown>) => void;

const rescueDocument = () => {
  const listeners: Record<string, Listener> = {};
  const root = { tag: "html" };
  const tab = { closest: () => null, click: vi.fn() };
  const doc = {
    documentElement: root,
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener;
    },
    elementFromPoint: vi.fn(() => tab),
  };
  const fire = (type: string, target: unknown) => {
    const event = { target, clientX: 10, clientY: 20, stopPropagation: vi.fn() };
    listeners[type](event);
    return event;
  };
  return { doc, root, tab, fire };
};

const pendingTransition = () => {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => (finish = resolve));
  return { ready: Promise.resolve(), finished, skipTransition: vi.fn(), finish };
};

describe("Rescate de clics durante una transición", () => {
  test("el toque salta la transición y el clic llega a lo que está bajo el dedo", () => {
    const { doc, root, tab, fire } = rescueDocument();
    const rescue = createClickRescue(doc as never);
    const transition = pendingTransition();
    rescue.track(transition);

    fire("pointerdown", root);
    expect(transition.skipTransition).toHaveBeenCalledOnce();
    const click = fire("click", root);
    expect(doc.elementFromPoint).toHaveBeenCalledWith(10, 20);
    expect(click.stopPropagation).toHaveBeenCalled();
    expect(tab.click).toHaveBeenCalledOnce();
  });

  test("fuera de una transición, o si el toque ya llegó a su elemento, no hace nada", async () => {
    const { doc, root, tab, fire } = rescueDocument();
    const rescue = createClickRescue(doc as never);

    fire("pointerdown", root);
    fire("click", root);
    expect(tab.click).not.toHaveBeenCalled();

    const transition = pendingTransition();
    rescue.track(transition);
    fire("pointerdown", tab);
    fire("click", tab);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(tab.click).not.toHaveBeenCalled();

    transition.finish();
    await transition.finished;
    fire("pointerdown", root);
    expect(transition.skipTransition).not.toHaveBeenCalled();
  });

  test("un clic sobre la raíz misma no se reenvía", () => {
    const { doc, root, fire } = rescueDocument();
    doc.elementFromPoint.mockReturnValue(root as never);
    const rescue = createClickRescue(doc as never);
    rescue.track(pendingTransition());
    fire("pointerdown", root);
    expect(fire("click", root).stopPropagation).not.toHaveBeenCalled();
  });

  test("se instala envolviendo toda transición del documento", () => {
    const { doc, root, fire } = rescueDocument();
    const transition = pendingTransition();
    const start = vi.fn((_update: () => void) => transition);
    const withStart = Object.assign(doc, { startViewTransition: start });
    installClickRescue(withStart as never);

    const update = () => {};
    expect(withStart.startViewTransition(update)).toBe(transition);
    expect(start).toHaveBeenCalledWith(update);
    fire("pointerdown", root);
    expect(transition.skipTransition).toHaveBeenCalledOnce();
  });

  test("sin soporte del navegador no instala nada", () => {
    const { doc } = rescueDocument();
    const add = vi.spyOn(doc, "addEventListener");
    installClickRescue(doc as never);
    installClickRescue(undefined);
    expect(add).not.toHaveBeenCalled();
  });
});

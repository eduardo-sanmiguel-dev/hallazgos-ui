import { describe, expect, test } from "vite-plus/test";

import { sharedElementTransition } from "../../app/_shared/utils/crossfade";
import {
  SHARED_EVIDENCE_NAMES,
  evidenceSharedElements,
  findEvidenceItem,
} from "../../app/features/hallazgos/_lib/sharedEvidence";

// Shared element al abrir y cerrar un hallazgo (View Transitions). Sin DOM en
// estas pruebas: elementos falsos con lo que usa el código.

const fakeElement = () => ({ style: { viewTransitionName: "" } }) as unknown as HTMLElement;

/** Documento falso: anota el nombre de cada elemento en la foto de antes y la de después. */
const fakeDocument = (finished: Promise<unknown> = Promise.resolve()) => {
  const log: string[] = [];
  return {
    log,
    doc: {
      visibilityState: "visible" as const,
      startViewTransition: (update: () => void) => {
        log.push("snapshot-before");
        update();
        log.push("snapshot-after");
        return { ready: Promise.resolve(), finished };
      },
    },
  };
};

describe("Shared element: la utilidad", () => {
  test("nombra el origen para la foto de antes y lo limpia antes del cambio", () => {
    const card = fakeElement();
    const { log, doc } = fakeDocument();
    let nameDuringUpdate = "unset";
    const animated = sharedElementTransition(
      {
        from: { "evidence-card": card, "evidence-title": null },
        update: () => {
          // En la foto de después solo el detalle lleva el nombre.
          nameDuringUpdate = card.style.viewTransitionName;
          log.push("update");
        },
      },
      { document: doc, prefersReducedMotion: () => false },
    );
    expect(animated).toBe(true);
    expect(log).toEqual(["snapshot-before", "update", "snapshot-after"]);
    expect(nameDuringUpdate).toBe("");
    expect(card.style.viewTransitionName).toBe("");
  });

  test("al cerrar nombra el destino tras el cambio y lo limpia al terminar", async () => {
    const card = fakeElement();
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const { doc } = fakeDocument(finished);
    let found = false;
    sharedElementTransition(
      {
        update: () => {},
        to: () => {
          found = true;
          return { "evidence-card": card };
        },
      },
      { document: doc, prefersReducedMotion: () => false },
    );
    expect(found).toBe(true);
    expect(card.style.viewTransitionName).toBe("evidence-card");
    finish();
    await finished;
    await Promise.resolve();
    expect(card.style.viewTransitionName).toBe("");
  });

  test("si el cambio falla, también limpia el destino", async () => {
    const card = fakeElement();
    const failed = Promise.reject(new Error("update"));
    const { doc } = fakeDocument(failed);
    sharedElementTransition(
      { update: () => {}, to: () => ({ "evidence-card": card }) },
      { document: doc, prefersReducedMotion: () => false },
    );
    await failed.catch(() => {});
    await Promise.resolve();
    expect(card.style.viewTransitionName).toBe("");
  });

  test("con 'reducir movimiento' o sin soporte, solo aplica el cambio sin nombrar nada", () => {
    const card = fakeElement();
    let updates = 0;
    const run = (env: Parameters<typeof sharedElementTransition>[1]) =>
      sharedElementTransition(
        { from: { "evidence-card": card }, update: () => updates++, to: () => ({ x: card }) },
        env,
      );
    expect(run({ document: fakeDocument().doc, prefersReducedMotion: () => true })).toBe(false);
    expect(
      run({ document: { visibilityState: "visible" }, prefersReducedMotion: () => false }),
    ).toBe(false);
    expect(updates).toBe(2);
    expect(card.style.viewTransitionName).toBe("");
  });
});

describe("Shared element: qué viaja al abrir un hallazgo", () => {
  /** Tarjeta (celular) o fila (escritorio) falsa con su título y estatus. */
  const fakeItem = (container: boolean) => {
    const title = fakeElement();
    const status = fakeElement();
    const item = Object.assign(fakeElement(), {
      hasAttribute: (name: string) => container && name === "data-shared-container",
      querySelector: (selector: string) =>
        selector.includes('"title"') ? title : selector.includes('"status"') ? status : null,
    });
    const inside = { closest: () => item } as unknown as Element;
    return { item, title, status, inside };
  };

  test("en celular viajan la tarjeta completa, el número y el estatus", () => {
    const { item, title, status, inside } = fakeItem(true);
    expect(evidenceSharedElements(inside)).toEqual({
      [SHARED_EVIDENCE_NAMES.container]: item,
      [SHARED_EVIDENCE_NAMES.title]: title,
      [SHARED_EVIDENCE_NAMES.status]: status,
    });
  });

  test("en la tabla solo viajan el número y el estatus (la fila no crece)", () => {
    const { title, status, inside } = fakeItem(false);
    expect(evidenceSharedElements(inside)).toEqual({
      [SHARED_EVIDENCE_NAMES.container]: undefined,
      [SHARED_EVIDENCE_NAMES.title]: title,
      [SHARED_EVIDENCE_NAMES.status]: status,
    });
  });

  test("sin tarjeta de origen (p. ej. un enlace), nada viaja", () => {
    expect(evidenceSharedElements(null)).toEqual({});
    expect(evidenceSharedElements({ closest: () => null } as unknown as Element)).toEqual({});
  });

  test("al cerrar busca la tarjeta del mismo hallazgo", () => {
    const selectors: string[] = [];
    const root = {
      querySelector: (selector: string) => {
        selectors.push(selector);
        return null;
      },
    } as unknown as ParentNode;
    expect(findEvidenceItem(42, root)).toBeNull();
    expect(selectors).toEqual(['[data-evidence-id="42"]']);
  });
});

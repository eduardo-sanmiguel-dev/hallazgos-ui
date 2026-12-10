import { afterEach, describe, expect, test } from "vite-plus/test";

import {
  changeKeyframes,
  EMPHASIS_SCALE,
  emphasisKeyframes,
} from "../../app/_shared/utils/emphasize";
import {
  clearJustSaved,
  markJustSaved,
  pendingJustSaved,
  peekJustSaved,
  savedRecordIds,
} from "../../app/_shared/utils/justSaved";

// Exageración: "pop" con destello, solo destello con "reducir movimiento", y
// lo recién guardado que la lista enfatiza una vez (change blindness).

describe("emphasisKeyframes", () => {
  test("crece y regresa, con el destello desde el inicio", () => {
    const frames = emphasisKeyframes("tinte", false);
    expect(frames[0]).toMatchObject({ backgroundColor: "tinte", offset: 0 });
    expect(frames.map((frame) => frame.transform)).toEqual([
      "scale(1)",
      `scale(${EMPHASIS_SCALE})`,
      "scale(1)",
    ]);
    // Sin fotograma final del fondo: vuelve al propio del elemento.
    expect(frames.slice(1).some((frame) => "backgroundColor" in frame)).toBe(false);
  });

  test("con 'reducir movimiento' solo el destello", () => {
    expect(emphasisKeyframes("tinte", true)).toEqual([{ backgroundColor: "tinte", offset: 0 }]);
  });
});

describe("registros recién guardados (markJustSaved)", () => {
  afterEach(() => clearJustSaved());

  test("se encuentran solo en su lista y si se muestran, sin consumirse", () => {
    markJustSaved("/zones", 7, "updated", 1000);
    expect(peekJustSaved("/areas", [7], 1000)).toBeNull();
    expect(peekJustSaved("/zones", [1, 2], 1000)).toBeNull();
    expect(peekJustSaved("/zones", [5, 7], 1000)).toEqual({ ids: ["7"], kind: "updated" });
    expect(peekJustSaved("/zones", ["7"], 1000)).toEqual({ ids: ["7"], kind: "updated" });
  });

  test("varios a la vez (altas en lote): solo los que se muestran", () => {
    markJustSaved("/gemba-walk/observers", [3, 4, 5], "created", 0);
    expect(peekJustSaved("/gemba-walk/observers", [4, 5, 9], 0)).toEqual({
      ids: ["4", "5"],
      kind: "created",
    });
  });

  test("al enfatizarlo se limpia; lo pendiente se consulta aunque no se muestre", () => {
    markJustSaved("/hallazgos", 7, "updated", 1000);
    expect(pendingJustSaved("/hallazgos", 1000)).toEqual({ ids: ["7"], kind: "updated" });
    clearJustSaved();
    expect(peekJustSaved("/hallazgos", [7], 1000)).toBeNull();
    expect(pendingJustSaved("/hallazgos", 1000)).toBeNull();
  });

  test("caduca: volver a la lista mucho después no lo enfatiza", () => {
    markJustSaved("/hallazgos", 7, "created", 0);
    expect(peekJustSaved("/hallazgos", [7], 30_000)).not.toBeNull();
    expect(peekJustSaved("/hallazgos", [7], 30_001)).toBeNull();
    // Ya caducado no vuelve.
    expect(peekJustSaved("/hallazgos", [7], 0)).toBeNull();
  });

  test("sin ids no anota nada", () => {
    markJustSaved("/zones", [], "created", 0);
    expect(pendingJustSaved("/zones", 0)).toBeNull();
  });
});

describe("savedRecordIds", () => {
  test("al editar, el registro editado; en un alta, lo que devolvió el API", () => {
    expect(savedRecordIds({ id: 999 }, 3)).toEqual([3]);
    expect(savedRecordIds({ id: 12, name: "x" }, 0)).toEqual([12]);
    expect(savedRecordIds([{ id: 1 }, { id: 2 }])).toEqual([1, 2]);
    expect(savedRecordIds({ ok: true })).toEqual([]);
    expect(savedRecordIds(undefined, null)).toEqual([]);
  });
});

describe("changeKeyframes", () => {
  test("destello sostenido sin crecer, y vuelve al fondo propio", () => {
    const frames = changeKeyframes("tinte");
    expect(frames).toEqual([
      { backgroundColor: "tinte", offset: 0 },
      { backgroundColor: "tinte", offset: 0.35 },
    ]);
    expect(frames.some((frame) => "transform" in frame)).toBe(false);
  });
});

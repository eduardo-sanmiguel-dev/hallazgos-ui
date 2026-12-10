import { describe, expect, test } from "vite-plus/test";

import type { EvidenceRow } from "../../app/_interfaces";
import {
  evidenceMenuSections,
  nextStep,
  type EvidenceActions,
} from "../../app/features/hallazgos/_constants/evidenceActions";

// Menú de acciones de un hallazgo: orden por flujo, consulta aparte y lo
// irreversible al final; el siguiente paso no se repite si ya es botón.

const row = { id: 1 } as EvidenceRow;
const can = (allowed: Partial<Record<"start" | "close" | "reassign" | "cancel", boolean>>) =>
  ({
    isActive: () => true,
    canStart: () => !!allowed.start,
    canClose: () => !!allowed.close,
    canReassign: () => !!allowed.reassign,
    canCancel: () => !!allowed.cancel,
  }) as EvidenceActions;

describe("Siguiente paso", () => {
  test("iniciar antes que cerrar; sin ninguno, nada", () => {
    expect(nextStep(can({ start: true, close: true }), row)).toBe("start");
    expect(nextStep(can({ close: true }), row)).toBe("close");
    expect(nextStep(can({ reassign: true, cancel: true }), row)).toBeNull();
  });
});

describe("Secciones del menú", () => {
  test("todo permitido: flujo, consulta y cancelar aparte", () => {
    expect(
      evidenceMenuSections(can({ start: true, close: true, reassign: true, cancel: true }), row),
    ).toEqual([["start", "close", "reassign"], ["details"], ["cancel"]]);
  });

  test("sin acciones de flujo ni cancelar, solo ver detalle", () => {
    expect(evidenceMenuSections(can({}), row)).toEqual([["details"]]);
  });

  test("con el siguiente paso como botón (tarjeta), no se repite", () => {
    const all = can({ start: true, close: true, reassign: true });
    expect(evidenceMenuSections(all, row, { primaryOutside: true })).toEqual([
      ["close", "reassign"],
      ["details"],
    ]);
    expect(
      evidenceMenuSections(can({ close: true, cancel: true }), row, { primaryOutside: true }),
    ).toEqual([["details"], ["cancel"]]);
  });
});

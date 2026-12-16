import { describe, expect, test } from "vite-plus/test";

import { EvaluationValues, type EmergencyTeam } from "../../app/_interfaces";
import { shouldGuardBeforeUnload } from "../../app/_hooks/useFormDraft";
import {
  getDefaultEvaluationFromEmergencyTeam,
  type LocalEvaluation,
} from "../../app/features/extinguisher-inspection/form/_lib/evaluation";
import {
  buildInspectionDraftFields,
  discardLockedInspectionForm,
  hasInspectionDraftContent,
  inspectionDraftForm,
  mergeRestoredInspectionDraft,
  pendingDraftEvaluations,
} from "../../app/features/extinguisher-inspection/form/_lib/inspectionDraft";

const newEvaluation = (
  id: number,
  extinguisherNumber: string,
  overrides: Partial<LocalEvaluation> = {},
): LocalEvaluation => ({
  ...getDefaultEvaluationFromEmergencyTeam({
    id,
    location: `Pasillo ${id}`,
    extinguisherNumber,
    typeOfExtinguisher: "PQS",
    capacity: 6,
  } as unknown as EmergencyTeam),
  ...overrides,
});

const savedEvaluation = (
  evaluationId: number,
  extinguisherNumber: string,
  index = 0,
): LocalEvaluation => ({
  ...newEvaluation(evaluationId, extinguisherNumber),
  uid: `saved-${evaluationId}-${index}`,
  saved: true,
});

describe("Borrador de inspección de extintores", () => {
  test("elige la clave del borrador según el modo y espera a que cargue la inspección en edición", () => {
    expect(inspectionDraftForm(0, false)).toBe("extinguisher-inspection:new");
    expect(inspectionDraftForm(0, true)).toBe("extinguisher-inspection:new");
    expect(inspectionDraftForm(Number.NaN, false)).toBe("extinguisher-inspection:new");

    // Mientras la API carga (o falló/no existe), el borrador queda desactivado
    // para no leerlo antes de tener las evaluaciones registradas ni pisarlo.
    expect(inspectionDraftForm(42, false)).toBeNull();
    expect(inspectionDraftForm(42, true)).toBe("extinguisher-inspection:edit:42");
    expect(inspectionDraftForm(43, true)).toBe("extinguisher-inspection:edit:43");
  });

  test("en edición guarda en el borrador solo las evaluaciones nuevas", () => {
    const saved = savedEvaluation(9601, "77");
    const fresh = newEvaluation(9501, "E2E-501");
    const form = {
      manufacturingPlantId: "3",
      evaluations: [fresh, saved],
    };

    expect(buildInspectionDraftFields(form, 42)).toEqual({
      manufacturingPlantId: "3",
      evaluations: [fresh],
    });
    expect(buildInspectionDraftFields(form, 0)).toBe(form);
  });

  test("filtra duplicados contra evaluaciones guardadas, escaneadas y repetidas en el borrador", () => {
    const saved77 = savedEvaluation(9601, "77", 0);
    // El id de una evaluación guardada puede coincidir con el emergencyTeamId de
    // otro extintor: no debe marcarlo como duplicado si el número difiere.
    const savedWithCollidingId = savedEvaluation(9502, "80", 1);
    const alreadyScanned = newEvaluation(9503, "81");

    const draftDupSavedByNumber = newEvaluation(9501, " 77 ");
    const draftValidWithCollidingId = newEvaluation(9502, "82");
    const draftDupScannedByTeamId = newEvaluation(9503, "999", { uid: "other-uid" });
    const draftDupByUid = newEvaluation(0, "888", { uid: saved77.uid });
    const draftValid = newEvaluation(9504, "83");
    const draftDupSelf = newEvaluation(9505, "83");
    const draftCorruptedSaved = { ...newEvaluation(9506, "84"), saved: true };

    const pending = pendingDraftEvaluations(
      [
        draftDupSavedByNumber,
        draftValidWithCollidingId,
        draftDupScannedByTeamId,
        draftDupByUid,
        draftValid,
        draftDupSelf,
        draftCorruptedSaved,
      ],
      [saved77, savedWithCollidingId, alreadyScanned],
    );

    expect(pending.map((item) => item.extinguisherNumber)).toEqual(["82", "83"]);
    expect(pending.every((item) => item.saved === false)).toBe(true);
  });

  test("no considera pendiente un borrador de edición cuyas evaluaciones ya están en el API", () => {
    const saved77 = savedEvaluation(9601, "77");
    const draftOnlySaved = {
      manufacturingPlantId: "3",
      evaluations: [newEvaluation(9501, "77")],
    };
    const draftWithPending = {
      manufacturingPlantId: "3",
      evaluations: [newEvaluation(9501, "77"), newEvaluation(9502, "78")],
    };

    expect(hasInspectionDraftContent(draftOnlySaved, 42, [saved77])).toBe(false);
    expect(hasInspectionDraftContent(draftWithPending, 42, [saved77])).toBe(true);
    expect(
      hasInspectionDraftContent({ manufacturingPlantId: "3", evaluations: [] }, 42, [saved77]),
    ).toBe(false);

    // En alta, cualquier evaluación cuenta como contenido.
    expect(hasInspectionDraftContent(draftOnlySaved, 0, [])).toBe(true);
    expect(hasInspectionDraftContent({ manufacturingPlantId: "3", evaluations: [] }, 0, [])).toBe(
      false,
    );
  });

  test("al restaurar en edición mezcla el borrador sobre las evaluaciones del API sin perder ni duplicar", () => {
    const saved77 = savedEvaluation(9601, "77", 0);
    const saved78 = savedEvaluation(9602, "78", 1);
    const scannedWhileOfferOpen = newEvaluation(9502, "502", { observations: "Escaneado ahora" });

    const draft501 = newEvaluation(9501, "501", {
      noveltyRecords: [{ conceptKey: "valve", status: EvaluationValues.NC }],
      observations: "Del borrador",
    });
    const draft77 = newEvaluation(9500, "77");
    const draft502 = newEvaluation(9502, "502", { observations: "Versión vieja del borrador" });

    const merged = mergeRestoredInspectionDraft(
      {
        manufacturingPlantId: "3",
        evaluations: [scannedWhileOfferOpen, saved77, saved78],
      },
      {
        manufacturingPlantId: "99",
        evaluations: [draft501, draft77, draft502],
      },
      42,
    );

    // Conserva la planta de la inspección cargada del API.
    expect(merged.manufacturingPlantId).toBe("3");
    // Agrega solo el 501; mantiene el 502 recién escaneado y los 77/78 del API.
    expect(merged.evaluations.map((item) => item.extinguisherNumber)).toEqual([
      "501",
      "502",
      "77",
      "78",
    ]);
    expect(merged.evaluations[0]).toMatchObject({
      saved: false,
      observations: "Del borrador",
      noveltyRecords: [{ conceptKey: "valve", status: EvaluationValues.NC }],
    });
    expect(merged.evaluations[1].observations).toBe("Escaneado ahora");
    expect(merged.evaluations[2].saved).toBe(true);
    expect(merged.evaluations[3].saved).toBe(true);

    // Si la planta actual estuviera vacía, conserva la del borrador como respaldo.
    const fallbackPlant = mergeRestoredInspectionDraft(
      { manufacturingPlantId: "", evaluations: [] },
      { manufacturingPlantId: "7", evaluations: [draft501] },
      42,
    );
    expect(fallbackPlant.manufacturingPlantId).toBe("7");
    expect(fallbackPlant.evaluations.map((item) => item.extinguisherNumber)).toEqual(["501"]);
  });

  test("al restaurar en alta sustituye el formulario completo", () => {
    const restored = {
      manufacturingPlantId: "5",
      evaluations: [newEvaluation(9501, "501")],
    };
    expect(
      mergeRestoredInspectionDraft({ manufacturingPlantId: "", evaluations: [] }, restored, 0),
    ).toBe(restored);
  });

  test("descartar un borrador bloqueado en edición conserva las evaluaciones guardadas y la planta", () => {
    const saved77 = savedEvaluation(9601, "77");
    const fresh501 = newEvaluation(9501, "501");

    expect(
      discardLockedInspectionForm(
        { manufacturingPlantId: "3", evaluations: [fresh501, saved77] },
        42,
      ),
    ).toEqual({
      manufacturingPlantId: "3",
      evaluations: [saved77],
    });

    expect(
      discardLockedInspectionForm({ manufacturingPlantId: "3", evaluations: [fresh501] }, 0),
    ).toEqual({
      manufacturingPlantId: "",
      evaluations: [],
    });
  });

  test("protege beforeunload y DeploymentUpdates cuando hay trabajo editable en edición", () => {
    // Cargando la inspección (form=null): no protege todavía.
    expect(shouldGuardBeforeUnload({ form: null, locked: false, hasContent: true })).toBe(false);

    // Sin evaluaciones nuevas (o con borrador solo ofrecido): no pregunta al recargar.
    expect(
      shouldGuardBeforeUnload({
        form: "extinguisher-inspection:edit:42",
        locked: false,
        hasContent: false,
      }),
    ).toBe(false);

    // En solo lectura (envío pendiente ya guardado): no pregunta.
    expect(
      shouldGuardBeforeUnload({
        form: "extinguisher-inspection:new",
        locked: true,
        hasContent: true,
      }),
    ).toBe(false);

    // Con evaluaciones nuevas en edición: protege contra recarga y deploy automático.
    expect(
      shouldGuardBeforeUnload({
        form: "extinguisher-inspection:edit:42",
        locked: false,
        hasContent: true,
      }),
    ).toBe(true);
  });
});

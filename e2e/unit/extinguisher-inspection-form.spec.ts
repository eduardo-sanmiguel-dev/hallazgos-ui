import { describe, expect, test } from "vite-plus/test";

import { EvaluationValues, type EmergencyTeam } from "../../app/_interfaces";
import {
  evaluationElementId,
  formatEvaluationDate,
  getDefaultEvaluationFromEmergencyTeam,
  noveltyCounts,
  parseQrToEmergencyTeamId,
} from "../../app/features/extinguisher-inspection/form/_lib/evaluation";
import {
  QR_MAX_SIDE,
  scaleToMaxSide,
} from "../../app/features/extinguisher-inspection/form/_lib/qrReader";

// Formulario de inspección de extintores: llave estable de cada evaluación,
// resumen de la evaluación contraída y lectura del QR.

describe("Evaluaciones de la inspección de extintores", () => {
  test("la escaneada lleva una llave del equipo, que no depende de su posición", () => {
    const evaluation = getDefaultEvaluationFromEmergencyTeam({
      id: 12,
      location: "Pasillo",
      extinguisherNumber: 5,
      typeOfExtinguisher: "PQS",
      capacity: 6,
    } as unknown as EmergencyTeam);

    expect(evaluation).toMatchObject({ uid: "team-12", saved: false, emergencyTeamId: 12 });
    expect(evaluationElementId(evaluation.uid)).toBe("evaluacion-team-12");
  });

  test("cuenta lo que no cumple y lo que no aplica", () => {
    expect(noveltyCounts({ noveltyRecords: [] })).toEqual({ nonCompliant: 0, notApplicable: 0 });
    expect(
      noveltyCounts({
        noveltyRecords: [
          { conceptKey: "valve", status: EvaluationValues.NC },
          { conceptKey: "hose", status: EvaluationValues.NA },
          { conceptKey: "seal", status: EvaluationValues.NC },
        ],
      }),
    ).toEqual({ nonCompliant: 2, notApplicable: 1 });
  });

  test("la fecha del resumen va en día/mes/año; sin fecha, null", () => {
    expect(formatEvaluationDate("2099-05-10")).toBe("10/05/2099");
    expect(formatEvaluationDate("")).toBeNull();
  });
});

describe("Lectura del QR del extintor", () => {
  test("toma el número del QR, solo o dentro de una URL", () => {
    expect(parseQrToEmergencyTeamId(" 9501 ")).toBe(9501);
    expect(parseQrToEmergencyTeamId("https://comportarte.example/equipo/42")).toBe(42);
    expect(parseQrToEmergencyTeamId("sin-numero")).toBeNull();
  });

  test("reduce la imagen de la cámara sin deformarla y no agranda la pequeña", () => {
    expect(scaleToMaxSide(1920, 1080)).toEqual({ width: QR_MAX_SIDE, height: 360 });
    expect(scaleToMaxSide(1080, 1920)).toEqual({ width: 360, height: QR_MAX_SIDE });
    expect(scaleToMaxSide(320, 240)).toEqual({ width: 320, height: 240 });
  });
});

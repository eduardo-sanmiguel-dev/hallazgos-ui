import { describe, expect, test } from "vite-plus/test";

import { evidenceDateLines } from "../../app/features/hallazgos/_constants/evidenceDates";
import { stringToDateWithTime } from "../../app/_shared/utils/dates";

// Columna "Fechas" de la lista de hallazgos (antes FR / FA / FC).

const CREATED = "2026-12-10T16:06:00.000Z";
const at = (minutes: number) => new Date(Date.parse(CREATED) + minutes * 60_000).toISOString();
const labels = (row: Parameters<typeof evidenceDateLines>[0]) =>
  evidenceDateLines(row).map(({ label }) => label);

describe("Fechas de un hallazgo en la lista", () => {
  test("recién creado: solo la de registro, sin '-' para el cierre", () => {
    expect(
      evidenceDateLines({ status: "Abierto", createdAt: CREATED, updatedAt: CREATED }),
    ).toEqual([{ key: "created", label: "Registrado", value: stringToDateWithTime(CREATED) }]);
  });

  test("actualizado después (comentario, reasignación): registro y actualización", () => {
    expect(labels({ status: "En progreso", createdAt: CREATED, updatedAt: at(90) })).toEqual([
      "Registrado",
      "Actualizado",
    ]);
  });

  test("cerrado: la actualización del cierre no se repite", () => {
    const lines = evidenceDateLines({
      status: "Cerrado",
      createdAt: CREATED,
      updatedAt: at(320),
      solutionDate: at(320),
    });
    expect(lines.map(({ label }) => label)).toEqual(["Registrado", "Cerrado"]);
    expect(lines[1].value).toBe(stringToDateWithTime(at(320)));
  });

  test("cerrado y comentado después: las tres, en orden", () => {
    expect(
      labels({ status: "Cerrado", createdAt: CREATED, updatedAt: at(600), solutionDate: at(320) }),
    ).toEqual(["Registrado", "Actualizado", "Cerrado"]);
  });

  test("cancelado: su fecha es la última actualización", () => {
    const lines = evidenceDateLines({ status: "Cancelado", createdAt: CREATED, updatedAt: at(45) });
    expect(lines.map(({ label }) => label)).toEqual(["Registrado", "Cancelado"]);
    expect(lines[1].value).toBe(stringToDateWithTime(at(45)));
  });

  // Datos históricos mal guardados (p. ej. 6 h antes del cierre): una
  // actualización imposible no se muestra.
  test("una actualización antes del registro o del cierre no se muestra", () => {
    expect(labels({ status: "Abierto", createdAt: CREATED, updatedAt: at(-30) })).toEqual([
      "Registrado",
    ]);
    expect(
      labels({ status: "Cerrado", createdAt: CREATED, updatedAt: at(100), solutionDate: at(460) }),
    ).toEqual(["Registrado", "Cerrado"]);
  });

  test("sin fecha de registro no muestra nada", () => {
    expect(evidenceDateLines({ status: "Abierto", createdAt: null })).toEqual([]);
  });
});

describe("Fechas de un hallazgo en la hora de su planta", () => {
  test("una planta de Bogotá muestra la hora de Bogotá", () => {
    const lines = evidenceDateLines({
      status: "Cerrado",
      createdAt: "2026-12-10T15:06:00.000Z",
      updatedAt: "2026-12-10T18:00:00.000Z",
      solutionDate: "2026-12-10T18:00:00.000Z",
      manufacturingPlant: { timeZone: "America/Bogota" },
    });
    expect(lines.map(({ value }) => value)).toEqual(["10/12/2026 10:06 am", "10/12/2026 1:00 pm"]);
  });
});

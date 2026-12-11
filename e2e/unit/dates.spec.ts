import { describe, expect, test } from "vite-plus/test";

import {
  stringToDate,
  stringToDateWithTime,
  updatedDateLabel,
} from "../../app/_shared/utils/dates";

// Última actualización: solo se muestra si se ve distinta a la creación.

const CREATED = "2026-10-21T14:25:10.000Z";
const plus = (ms: number) => new Date(Date.parse(CREATED) + ms).toISOString();

describe("Fecha de última actualización", () => {
  test("igual a la creación no se muestra", () => {
    expect(updatedDateLabel(CREATED, CREATED)).toBeNull();
  });

  test("dentro del mismo minuto tampoco (se vería igual)", () => {
    // Al crear, la API guarda ambas con milisegundos o segundos de diferencia.
    expect(updatedDateLabel(CREATED, plus(15))).toBeNull();
    expect(updatedDateLabel(CREATED, plus(40_000))).toBeNull();
  });

  test("editada en otro minuto se muestra con el formato de la tabla", () => {
    const updated = plus(5 * 60_000);
    expect(updatedDateLabel(CREATED, updated)).toBe(stringToDateWithTime(updated));
    expect(updatedDateLabel(CREATED, plus(2 * 24 * 60 * 60_000))).not.toBeNull();
  });

  test("sin fecha de actualización no muestra nada", () => {
    expect(updatedDateLabel(CREATED, null)).toBeNull();
    expect(updatedDateLabel(CREATED, undefined)).toBeNull();
  });

  test("acepta Date además de texto", () => {
    expect(updatedDateLabel(new Date(CREATED), new Date(CREATED))).toBeNull();
  });
});

describe("Fecha con el mes en letra", () => {
  test("el mes sale en español (antes, en inglés)", () => {
    expect(stringToDate("2018-10-18T12:00:00")).toBe("18 octubre 2018");
    expect(stringToDate(new Date(2025, 2, 11, 12))).toBe("11 marzo 2025");
  });
});

// Cada planta su zona: la hora se muestra en la de la planta, no en la del
// navegador de quien consulta.
describe("Fechas en la zona horaria de la planta", () => {
  const INSTANT = "2026-12-10T15:06:00.000Z";

  test("la misma fecha en Bogotá y en México", () => {
    expect(stringToDateWithTime(INSTANT, "America/Bogota")).toBe("10/12/2026 10:06 am");
    expect(stringToDateWithTime(INSTANT, "America/Mexico_City")).toBe("10/12/2026 9:06 am");
  });

  test("plantas del mismo país con zonas distintas", () => {
    expect(stringToDateWithTime(INSTANT, "America/Cancun")).toBe("10/12/2026 10:06 am");
    expect(stringToDateWithTime(INSTANT, "America/Tijuana")).toBe("10/12/2026 7:06 am");
  });

  test("sin zona o con una desconocida, la del navegador", () => {
    expect(stringToDateWithTime(INSTANT, null)).toBe(stringToDateWithTime(INSTANT));
    expect(stringToDateWithTime(INSTANT, "No/Existe")).toBe(stringToDateWithTime(INSTANT));
  });

  test("la actualización se compara en la misma zona", () => {
    const updated = new Date(Date.parse(INSTANT) + 90 * 60_000).toISOString();
    expect(updatedDateLabel(INSTANT, updated, "America/Bogota")).toBe("10/12/2026 11:36 am");
  });
});

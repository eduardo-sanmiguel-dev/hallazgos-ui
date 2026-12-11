import { describe, expect, test } from "vite-plus/test";

import {
  DEFAULT_PLANT_TIME_ZONE,
  PLANT_TIME_ZONES,
  plantTimeZoneOptions,
  utcOffsetLabel,
} from "../../app/_shared/constants/timeZones";

describe("Zonas horarias de planta", () => {
  test("todas las zonas del selector las conoce el navegador", () => {
    for (const { value } of PLANT_TIME_ZONES) {
      expect(() => new Intl.DateTimeFormat("es", { timeZone: value })).not.toThrow();
    }
    expect(PLANT_TIME_ZONES.map(({ value }) => value)).toContain(DEFAULT_PLANT_TIME_ZONE);
  });

  test("desfase de cada zona en la fecha dada", () => {
    const at = new Date("2026-12-10T12:00:00Z");
    expect(utcOffsetLabel("America/Bogota", at)).toBe("UTC-05:00");
    expect(utcOffsetLabel("America/Mexico_City", at)).toBe("UTC-06:00");
    expect(utcOffsetLabel("UTC", at)).toBe("UTC+00:00");
    expect(utcOffsetLabel("No/Existe", at)).toBe("");
  });

  test("las opciones llevan su desfase y conservan una zona fuera de la lista", () => {
    const options = plantTimeZoneOptions("America/Lima");
    expect(options).toHaveLength(PLANT_TIME_ZONES.length + 1);
    expect(options.at(-1)).toEqual({
      value: "America/Lima",
      label: "America/Lima (UTC-05:00)",
    });
    expect(plantTimeZoneOptions("America/Bogota")).toHaveLength(PLANT_TIME_ZONES.length);
    expect(plantTimeZoneOptions()[0].label).toMatch(/^México · Centro .* \(UTC-0[56]:00\)$/);
  });
});

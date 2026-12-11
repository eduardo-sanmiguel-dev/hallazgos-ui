import { describe, expect, test } from "vite-plus/test";

import {
  drillDownHint,
  hallazgosHref,
  sankeyHref,
} from "../../app/features/dashboard/_lib/hallazgosLink";

const filters = {
  manufacturingPlantId: "1",
  startDate: "01/11/2026",
  endDate: "30/11/2026",
  mainTypeIds: ["3"],
  areaIds: ["5", "6"],
  responsibleIds: ["9"],
  states: ["Abierto"],
};

const query = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams);

describe("Dashboard: enlace a la lista de hallazgos", () => {
  test("lleva todos los filtros del dashboard", () => {
    expect(query(hallazgosHref(filters))).toEqual({
      manufacturingPlantId: "1",
      startDate: "01/11/2026",
      endDate: "30/11/2026",
      mainTypeIds: "3",
      areaIds: "5,6",
      responsibleIds: "9",
      states: "Abierto",
    });
  });

  test("sin filtros, la lista sin parámetros", () => {
    expect(
      hallazgosHref({
        manufacturingPlantId: "",
        startDate: "",
        endDate: "",
        mainTypeIds: [],
        areaIds: [],
        responsibleIds: [],
        states: [],
      }),
    ).toBe("/hallazgos");
  });

  test("el punto de la gráfica reemplaza su filtro y conserva los demás", () => {
    const zone = query(hallazgosHref(filters, { areaIds: [7, 8] }));
    expect(zone).toMatchObject({ areaIds: "7,8", mainTypeIds: "3", states: "Abierto" });

    const status = query(hallazgosHref(filters, { states: ["Cerrado"] }));
    expect(status).toMatchObject({ states: "Cerrado", areaIds: "5,6" });

    const type = query(hallazgosHref(filters, { mainTypeIds: [4] }));
    expect(type).toMatchObject({ mainTypeIds: "4", responsibleIds: "9" });

    // Barra de responsables: esa persona y ese estatus.
    const bar = query(hallazgosHref(filters, { responsibleIds: [12], states: ["En progreso"] }));
    expect(bar).toMatchObject({ responsibleIds: "12", states: "En progreso", areaIds: "5,6" });
  });

  test("la ayuda del tooltip solo en puntos que abren la lista", () => {
    expect(drillDownHint(true)).toContain("Clic para ver estos hallazgos");
    expect(drillDownHint(false)).toBe("");
  });

  // "Sin zona" reemplaza las zonas elegidas en el dashboard: con ambas la
  // lista no tendría resultados.
  test("'Sin zona' abre la lista con withoutArea y sin las zonas", () => {
    const link = query(hallazgosHref(filters, { withoutArea: true }));
    expect(link).toMatchObject({ withoutArea: "true", responsibleIds: "9" });
    expect(link).not.toHaveProperty("areaIds");
  });
});

describe("Dashboard: clic en el diagrama de flujo", () => {
  const base = { ...filters, areaIds: [], states: [] };
  const href = (point: Parameters<typeof sankeyHref>[1]) => {
    const value = sankeyHref(base, point);
    return value === null ? null : query(value);
  };

  test("estatus, zona y flujo entre ambos", () => {
    expect(href({ isNode: true, column: 1, name: "Abierto" })).toMatchObject({
      states: "Abierto",
    });
    expect(href({ isNode: true, column: 0, name: "Almacén", areaIds: [7] })).toMatchObject({
      areaIds: "7",
    });
    expect(href({ areaIds: [7], toName: "Cerrado" })).toMatchObject({
      areaIds: "7",
      states: "Cerrado",
    });
  });

  // Antes no hacía nada y RUM lo registraba como clic sin respuesta.
  test("un flujo desde 'Sin zona' abre ese estatus sin zona", () => {
    const flow = href({ areaIds: [], toName: "Abierto" });
    expect(flow).toMatchObject({ states: "Abierto", mainTypeIds: "3", withoutArea: "true" });
    expect(flow).not.toHaveProperty("areaIds");
  });

  test("el nodo 'Sin zona' abre los hallazgos sin zona", () => {
    expect(href({ isNode: true, column: 0, name: "Sin zona", areaIds: [] })).toMatchObject({
      withoutArea: "true",
    });
  });

  test("un flujo sin estatus de destino no abre nada", () => {
    expect(href({ areaIds: [7] })).toBeNull();
  });
});

import { describe, expect, test } from "vite-plus/test";

import { drillDownHint, hallazgosHref } from "../../app/features/dashboard/_lib/hallazgosLink";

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
});

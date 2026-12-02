import { describe, expect, test } from "vite-plus/test";
import Highcharts from "highcharts/esm/highcharts.src.js";

import { restrictChartMarkup } from "../../app/_shared/libs/highchartsMarkup";

// Nombres capturados por usuarios en tooltips y títulos de las gráficas: el
// sanitizador de Highcharts no debe dejar ligas ni imágenes externas.

describe("Highcharts: marcado en nombres de usuarios", () => {
  restrictChartMarkup(Highcharts.AST);
  // Método estático público de Highcharts que sus tipos no declaran.
  const ast = Highcharts.AST as unknown as {
    filterUserAttributes: (attributes: Record<string, string>) => Record<string, string>;
  };
  const filter = (attributes: Record<string, string>) =>
    ast.filterUserAttributes({ ...attributes });

  test("quita ligas e imágenes hacia otros sitios", () => {
    for (const href of [
      "https://otro.sitio",
      "http://otro.sitio",
      "mailto:a@b.c",
      "/ruta",
      "./x",
    ]) {
      expect(filter({ href }), href).toEqual({});
      expect(filter({ src: href }), href).toEqual({});
    }
  });

  test("conserva referencias internas y estilos", () => {
    expect(filter({ href: "#grad" })).toEqual({ href: "#grad" });
    expect(filter({ style: "font-size: 10px" })).toEqual({ style: "font-size: 10px" });
  });

  test("sigue quitando eventos (control propio de Highcharts)", () => {
    expect(filter({ onclick: "alert(1)" })).toEqual({});
  });
});

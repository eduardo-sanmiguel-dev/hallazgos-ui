import { describe, expect, test } from "vite-plus/test";

import {
  pdfProgressLabel,
  pdfProgressPercent,
} from "../../app/features/dashboard/_lib/pdfProgress";

// Informe PDF del dashboard: cada paso real con su texto y su avance.

describe("pasos del informe PDF", () => {
  test("los pasos sin medida no inventan un porcentaje", () => {
    for (const step of ["charts", "drawing", "preparing"] as const) {
      expect(pdfProgressPercent({ step })).toBeNull();
    }
    expect(pdfProgressLabel({ step: "charts" })).toBe("Cargando todas las gráficas…");
    expect(pdfProgressLabel({ step: "drawing" })).toBe("Esperando a que terminen de dibujarse…");
  });

  test("al agregar, cuál gráfica va y el avance de las ya agregadas", () => {
    expect(pdfProgressLabel({ step: "adding", done: 0, total: 9 })).toBe(
      "Agregando gráfica 1 de 9…",
    );
    expect(pdfProgressPercent({ step: "adding", done: 0, total: 9 })).toBe(0);
    expect(pdfProgressLabel({ step: "adding", done: 8, total: 9 })).toBe(
      "Agregando gráfica 9 de 9…",
    );
    expect(pdfProgressPercent({ step: "adding", done: 3, total: 9 })).toBe(33);
  });

  test("al final, completo y descargando", () => {
    expect(pdfProgressLabel({ step: "saving" })).toBe("Descargando informe…");
    expect(pdfProgressPercent({ step: "saving" })).toBe(100);
  });
});

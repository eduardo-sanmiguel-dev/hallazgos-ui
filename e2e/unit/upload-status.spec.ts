import { describe, expect, test } from "vite-plus/test";

import { DEFAULT_SAVING_LABEL, uploadStatus } from "../../app/_shared/utils/uploadStatus";

// Al guardar con foto: porcentaje mientras sube; ya subida, lo que hace la API.

describe("uploadStatus", () => {
  test("mientras sube, el porcentaje redondeado", () => {
    expect(uploadStatus(0)).toEqual({ label: "Subiendo foto… 0%", percent: 0 });
    expect(uploadStatus(42.6)).toEqual({ label: "Subiendo foto… 43%", percent: 42.6 });
  });

  test("ya subida, dice qué hace la API (sin un 100 % que parezca atorado)", () => {
    expect(uploadStatus(100, "Guardando hallazgo y avisando por correo…")).toEqual({
      label: "Guardando hallazgo y avisando por correo…",
      percent: null,
    });
  });

  test("sin texto propio, uno genérico", () => {
    expect(uploadStatus(100)).toEqual({ label: DEFAULT_SAVING_LABEL, percent: null });
  });
});

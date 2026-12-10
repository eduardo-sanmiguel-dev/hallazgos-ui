import { describe, expect, test } from "vite-plus/test";

import { routePath } from "../../app/_shared/utils/routePreload";

// Precarga de pantallas: la ruta de un enlace, como la registra el router.

describe("routePath", () => {
  test("sin consulta, ancla ni '/' final", () => {
    expect(routePath("/hallazgos?evidenceId=4")).toBe("/hallazgos");
    expect(routePath("/zones/form#datos")).toBe("/zones/form");
    expect(routePath("/dashboard/")).toBe("/dashboard");
  });

  test("la raíz se queda como está", () => {
    expect(routePath("/")).toBe("/");
  });
});

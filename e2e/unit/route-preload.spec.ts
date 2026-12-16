import { describe, expect, test } from "vite-plus/test";

import { routePath, shouldSkipIdlePreload } from "../../app/_shared/utils/routePreload";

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

describe("shouldSkipIdlePreload", () => {
  test("omite precarga con ahorro de datos o conexiones 2g/slow-2g", () => {
    expect(shouldSkipIdlePreload({ saveData: true, effectiveType: "4g" })).toBe(true);
    expect(shouldSkipIdlePreload({ saveData: false, effectiveType: "2g" })).toBe(true);
    expect(shouldSkipIdlePreload({ effectiveType: "slow-2g" })).toBe(true);
  });

  test("permite precarga en redes 3g/4g o cuando la API no existe", () => {
    expect(shouldSkipIdlePreload({ saveData: false, effectiveType: "4g" })).toBe(false);
    expect(shouldSkipIdlePreload({ effectiveType: "3g" })).toBe(false);
    expect(shouldSkipIdlePreload(undefined)).toBe(false);
  });
});

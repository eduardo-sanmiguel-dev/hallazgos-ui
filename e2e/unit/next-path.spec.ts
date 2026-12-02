import { describe, expect, test } from "vite-plus/test";

import { canonicalPath, loginPathFor, safeNextPath } from "../../app/_shared/utils/nextPath";

// Ruta de regreso después del login (`/?next=`): solo rutas de la app.

describe("Ruta de regreso al iniciar sesión", () => {
  test("acepta rutas internas con su búsqueda", () => {
    expect(safeNextPath("/hallazgos?evidenceId=42")).toBe("/hallazgos?evidenceId=42");
    expect(safeNextPath("/gemba-walk/view?id=3")).toBe("/gemba-walk/view?id=3");
  });

  test("descarta otros sitios, el login y valores vacíos", () => {
    for (const value of [
      "https://otro.sitio/hallazgos",
      "//otro.sitio",
      "/\\otro.sitio",
      // Segmentos "." / ".." que al normalizar dejan "//otro.sitio".
      "/.//otro.sitio",
      "/..//otro.sitio",
      "/%2e//otro.sitio",
      "/.\\/otro.sitio",
      "/hallazgos/..//otro.sitio",
      "javascript:alert(1)",
      "hallazgos",
      "/",
      "",
      null,
      undefined,
    ]) {
      expect(safeNextPath(value), String(value)).toBeNull();
    }
  });

  test("el login lleva la ruta pedida codificada", () => {
    expect(loginPathFor("/hallazgos", "?evidenceId=42")).toBe(
      "/?next=%2Fhallazgos%3FevidenceId%3D42",
    );
    expect(loginPathFor("/", "")).toBe("/");
  });
});

describe("Ruta canónica (diagonales al inicio y al final)", () => {
  test("quita las diagonales finales y conserva la búsqueda", () => {
    expect(canonicalPath("/hallazgos/", "?evidenceId=1")).toBe("/hallazgos?evidenceId=1");
    expect(canonicalPath("/zones/form///", "")).toBe("/zones/form");
  });

  test("deja igual una ruta que ya es canónica", () => {
    for (const pathname of ["/", "/hallazgos", "/zones/form"]) {
      expect(canonicalPath(pathname, "?x=1"), pathname).toBeNull();
    }
  });

  test("nunca devuelve una ruta de otro sitio (//sitio)", () => {
    for (const [pathname, expected] of [
      ["//otro.sitio/", "/otro.sitio"],
      ["///otro.sitio//", "/otro.sitio"],
      ["//otro.sitio", "/otro.sitio"],
      ["//", "/"],
    ]) {
      const result = canonicalPath(pathname, "?a=1");
      expect(result, pathname).toBe(`${expected}?a=1`);
      expect(new URL(result!, "http://app.local").origin).toBe("http://app.local");
    }
  });
});

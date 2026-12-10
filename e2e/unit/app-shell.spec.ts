import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, test } from "vite-plus/test";

// Esqueleto de la carga inicial: public/app-shell.js marca en <html> el tema
// y el tipo de pantalla antes de pintar, para que el CSS de index.html dibuje
// el marco correcto (sin menú en las públicas, sin barra inferior en los
// formularios). Se ejecuta tal cual se sirve.

const SCRIPT = readFileSync(resolve("public/app-shell.js"), "utf8");

type Options = { path: string; stored?: string | null; systemDark?: boolean; noStorage?: boolean };

const run = ({ path, stored = null, systemDark = false, noStorage = false }: Options) => {
  const attributes: Record<string, string> = {};
  runInNewContext(SCRIPT, {
    document: {
      documentElement: {
        setAttribute: (name: string, value: string) => (attributes[name] = value),
      },
    },
    localStorage: {
      getItem: () => {
        if (noStorage) throw new Error("SecurityError");
        return stored;
      },
    },
    location: { pathname: path },
    window: { matchMedia: () => ({ matches: systemDark }) },
  });
  return attributes;
};

describe("tipo de pantalla", () => {
  test.each([
    ["/", "public"],
    ["/privacy", "public"],
    ["/terms/", "public"],
    ["/unsubscribe", "public"],
    ["/hallazgos", "app"],
    ["/dashboard", "app"],
    ["/privacy-settings", "app"],
    ["/hallazgos/form", "form"],
    ["/gemba-walk/form/", "form"],
    ["/extinguisher-inspection/form", "form"],
    ["/formatos", "app"],
  ])("%s → %s", (path, kind) => {
    expect(run({ path })["data-shell"]).toBe(kind);
  });
});

describe("tema", () => {
  test("el que eligió la persona manda sobre el del sistema", () => {
    expect(run({ path: "/", stored: "dark" })["data-shell-theme"]).toBe("dark");
    expect(run({ path: "/", stored: "light", systemDark: true })["data-shell-theme"]).toBe("light");
  });

  test("con «sistema» o sin elegir, el del sistema", () => {
    expect(run({ path: "/", stored: "system", systemDark: true })["data-shell-theme"]).toBe("dark");
    expect(run({ path: "/", stored: null })["data-shell-theme"]).toBe("light");
  });

  test("sin almacén (modo privado estricto) no falla y usa el del sistema", () => {
    expect(run({ path: "/", noStorage: true, systemDark: true })["data-shell-theme"]).toBe("dark");
  });
});

describe("index.html", () => {
  const html = readFileSync(resolve("index.html"), "utf8");

  test("el script es externo (la CSP no permite scripts en línea) y va antes del esqueleto", () => {
    expect(html).toContain('<script src="/app-shell.js"></script>');
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    expect(html.indexOf("/app-shell.js")).toBeLessThan(html.indexOf('id="app-shell"'));
  });

  test("el esqueleto está fuera de #root y se anuncia como carga", () => {
    expect(html).toMatch(/<div id="app-shell" role="status" aria-label="Cargando la aplicación">/);
    expect(html.indexOf('id="app-shell"')).toBeLessThan(html.indexOf('id="root"'));
  });
});

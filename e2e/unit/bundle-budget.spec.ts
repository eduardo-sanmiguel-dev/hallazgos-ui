import { afterEach, describe, expect, test } from "vite-plus/test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkBundleBudget } from "../../scripts/bundle-budget.mjs";

const tempDirs: string[] = [];

const createFixture = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "hallazgos-budget-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "assets"), { recursive: true });
  for (const [relativePath, content] of Object.entries(files)) {
    writeFileSync(join(dir, relativePath), content);
  }
  return dir;
};

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("checkBundleBudget", () => {
  test("pasa cuando el entry respeta el presupuesto, no incluye RUM y /epp no importa EvidencePreview", () => {
    const dir = createFixture({
      "index.html":
        '<script type="module" src="/assets/index-ok.js"></script><link rel="modulepreload" href="/assets/vendor-ok.js">',
      "assets/index-ok.js": 'console.log("app");',
      "assets/vendor-ok.js": "export const ok = true;",
      "assets/epp-ok.js": 'export const title = "EPP - Equipos de protección personal";',
    });

    const result = checkBundleBudget(dir, { maxEntryRawBytes: 1024 });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.eppChunk).toBe("epp-ok.js");
  });

  test("falla si @openobserve/browser-rum aparece en el entry o excede el techo de bytes", () => {
    const dir = createFixture({
      "index.html": '<script type="module" src="/assets/index-bad.js"></script>',
      "assets/index-bad.js": "x".repeat(2048),
      "assets/index-bad.js.map": JSON.stringify({
        sources: ["../../node_modules/@openobserve/browser-rum/esm/entries/main.mjs"],
      }),
    });

    const result = checkBundleBudget(dir, { maxEntryRawBytes: 1024 });
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("@openobserve/browser-rum"))).toBe(true);
    expect(result.errors.some((error) => error.includes("excede el presupuesto"))).toBe(true);
  });

  test("falla si el chunk de /epp importa EvidencePreview", () => {
    const dir = createFixture({
      "index.html": '<script type="module" src="/assets/index-ok.js"></script>',
      "assets/index-ok.js": 'console.log("ok");',
      "assets/epp-bad.js":
        'import "./EvidencePreview-abc.js"; export const title = "EPP - Equipos de protección personal";',
    });

    const result = checkBundleBudget(dir, { maxEntryRawBytes: 1024 });
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("EvidencePreview"))).toBe(true);
  });
});

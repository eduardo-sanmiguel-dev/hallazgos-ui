import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { precompressAssets } from "./precompress.mjs";
import { checkBundleBudget } from "./bundle-budget.mjs";

// The bundle and the published JSON always share one deployment ID.
const version = randomUUID();
console.log(`Versión de UI: ${version}`);
const result = spawnSync(
  process.execPath,
  ["scripts/toolchain.mjs", "build", ...process.argv.slice(2)],
  {
    stdio: "inherit",
    env: { ...process.env, VITE_APP_VERSION: version },
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
// `.gz` de cada asset para nginx (gzip_static) y scripts/serve.mjs, en la
// carpeta de salida real (las e2e compilan con --outDir dist.e2e).
const args = process.argv.slice(2);
const outDirFlag = args.indexOf("--outDir");
const outDir = outDirFlag >= 0 ? args[outDirFlag + 1] : (process.env.VITE_BUILD_OUT_DIR ?? "dist");
const modeFlag = args.indexOf("--mode");
const mode = modeFlag >= 0 ? args[modeFlag + 1] : "production";
const assetsDir = join(outDir, "assets");
const written = existsSync(assetsDir) ? await precompressAssets(assetsDir) : [];
console.log(`Assets precomprimidos: ${written.length}`);

// Presupuesto de bundle: el cierre de entrada no debe incluir @openobserve/browser-rum
// ni superar el techo calibrado, y /epp no debe acoplarse a EvidencePreview.
const budget = checkBundleBudget(outDir, { enforceSize: mode !== "development" });
console.log(
  `Entry JS: ${(budget.entryRawBytes / 1024).toFixed(2)} KB raw (${(budget.entryGzipBytes / 1024).toFixed(2)} KB gzip, ${budget.entryFiles.length} archivos)`,
);
if (!budget.ok) {
  for (const error of budget.errors) console.error(`Presupuesto de bundle: ${error}`);
  process.exit(1);
}

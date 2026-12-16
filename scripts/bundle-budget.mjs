import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Presupuesto calibrado tras desacoplar @openobserve/browser-rum, MainLayout y
// el barrel @services del entry (~602 KB raw / ~196 KB gzip; antes 1,073 KB).
export const DEFAULT_MAX_ENTRY_RAW_BYTES = 700 * 1024;

const ENTRY_JS_PATTERN = /(?:src|href)="(\/assets\/[^"]+\.js)"/g;
const RUM_SOURCE_MARKER = /@openobserve\/browser-rum|browser-rum/i;
const EVIDENCE_PREVIEW_MARKER = /EvidencePreview/;

const readMapSources = (jsPath) => {
  const mapPath = `${jsPath}.map`;
  if (!existsSync(mapPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(mapPath, "utf8"));
    return Array.isArray(parsed.sources) ? parsed.sources : [];
  } catch {
    return [];
  }
};

/**
 * Verifica el presupuesto y las invariantes de bundle sobre un directorio de
 * salida de Vite (`dist/`):
 * 1. El cierre de entrada (`index.html` script + modulepreload) no incluye
 *    `@openobserve/browser-rum`.
 * 2. El tamaño raw del cierre de entrada no supera `maxEntryRawBytes` (en
 *    builds de producción).
 * 3. El chunk de `/epp` no importa `EvidencePreview` (acoplamiento con
 *    Hallazgos).
 */
export function checkBundleBudget(
  outDir,
  { maxEntryRawBytes = DEFAULT_MAX_ENTRY_RAW_BYTES, enforceSize = true } = {},
) {
  const indexHtmlPath = join(outDir, "index.html");
  if (!existsSync(indexHtmlPath)) {
    return {
      ok: false,
      errors: [`No se encontró ${indexHtmlPath} para verificar el presupuesto de bundle.`],
      entryRawBytes: 0,
      entryGzipBytes: 0,
      entryFiles: [],
      eppChunk: null,
    };
  }

  const html = readFileSync(indexHtmlPath, "utf8");
  const entryFiles = [...new Set([...html.matchAll(ENTRY_JS_PATTERN)].map((match) => match[1]))];
  const errors = [];
  let entryRawBytes = 0;
  let entryGzipBytes = 0;

  for (const assetPath of entryFiles) {
    const fullPath = join(outDir, assetPath.replace(/^\//, ""));
    if (!existsSync(fullPath)) {
      errors.push(`Asset de entrada faltante: ${assetPath}`);
      continue;
    }
    const rawSize = statSync(fullPath).size;
    entryRawBytes += rawSize;
    const gzPath = `${fullPath}.gz`;
    if (existsSync(gzPath)) {
      entryGzipBytes += statSync(gzPath).size;
    }

    const sources = readMapSources(fullPath);
    const hasRumInMap = sources.some((source) => RUM_SOURCE_MARKER.test(source));
    const code = readFileSync(fullPath, "utf8");
    // Un import dinámico en observability.ts solo referencia un chunk aparte;
    // la inclusión real del SDK aparece en el sourcemap o en cadenas del SDK.
    const hasRumInCode =
      /browser-rum\/esm|@openobserve\/browser-rum["']/.test(code) ||
      code.includes("OO_RUM") ||
      (code.includes("openobserveRum") && code.includes("makeRumPublicApi"));
    if (hasRumInMap || hasRumInCode) {
      errors.push(
        `El bundle de entrada (${assetPath}) incluye @openobserve/browser-rum; debe cargarse de forma diferida.`,
      );
    }
  }

  if (enforceSize && entryRawBytes > maxEntryRawBytes) {
    errors.push(
      `El cierre de entrada (${(entryRawBytes / 1024).toFixed(2)} KB raw) excede el presupuesto de ${(maxEntryRawBytes / 1024).toFixed(0)} KB.`,
    );
  }

  // Verificar que /epp no arrastre EvidencePreview (acoplamiento con Hallazgos).
  const assetsDir = join(outDir, "assets");
  let eppChunk = null;
  if (existsSync(assetsDir)) {
    const jsAssets = readdirSync(assetsDir).filter((name) => name.endsWith(".js"));
    for (const fileName of jsAssets) {
      const fullPath = join(assetsDir, fileName);
      const code = readFileSync(fullPath, "utf8");
      if (!code.includes("EPP - Equipos de protección personal")) continue;
      eppChunk = fileName;
      const sources = readMapSources(fullPath);
      const importsPreviewInMap = sources.some((source) => EVIDENCE_PREVIEW_MARKER.test(source));
      const importsPreviewInCode = EVIDENCE_PREVIEW_MARKER.test(code);
      if (importsPreviewInMap || importsPreviewInCode) {
        errors.push(
          `El chunk de /epp (${fileName}) importa EvidencePreview; usa SlideUpTransition compartida.`,
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    entryRawBytes,
    entryGzipBytes,
    entryFiles,
    eppChunk,
  };
}

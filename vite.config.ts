import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import manifest from "./app/manifest";
import { SECURITY_HEADERS_FILE, securityHeaders } from "./scripts/csp.mjs";
import { devLoginEnv } from "./scripts/dev-login.mjs";
import {
  SERVICE_WORKER_FILE,
  buildServiceWorker,
  serviceWorkerAssets,
} from "./scripts/service-worker.mjs";
import tsconfig from "./tsconfig.json";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const version =
    process.env.VITE_APP_VERSION ?? (mode === "development" ? "development" : randomUUID());
  // Only this allowlist enters the browser; server/CI secrets are never injected.
  // Legacy names keep the existing VPS .env files usable during migration.
  const publicEnv = {
    VITE_API_URL: env.VITE_API_URL ?? env.NEXT_PUBLIC_URL_API ?? "http://localhost:4000/api/v1",
    VITE_API_ORIGIN: env.VITE_API_ORIGIN ?? env.NEXT_PUBLIC_URL_API_RAW ?? "http://localhost:4000",
    VITE_APP_VERSION: version,
    VITE_OPENOBSERVE_SITE: env.VITE_OPENOBSERVE_SITE ?? env.NEXT_PUBLIC_OPENOBSERVE_SITE ?? "",
    VITE_OPENOBSERVE_CLIENT_TOKEN:
      env.VITE_OPENOBSERVE_CLIENT_TOKEN ?? env.NEXT_PUBLIC_OPENOBSERVE_CLIENT_TOKEN ?? "",
    VITE_OPENOBSERVE_ORG: env.VITE_OPENOBSERVE_ORG ?? env.NEXT_PUBLIC_OPENOBSERVE_ORG ?? "default",
    // Prellenado del login: vacío fuera de development (ver scripts/dev-login.mjs).
    ...devLoginEnv(mode, env),
  };
  return {
    envPrefix: [],
    plugins: lazyPlugins(() => [
      react(),
      // El build de coverage (pnpm test:e2e:coverage) va sin React Compiler: sus
      // cachés de memoización agregan ramas y funciones que no están en app/ y
      // el reporte dejaría de reflejar el código fuente. test:e2e sí lo usa.
      ...(process.env.E2E_COVERAGE === "1" ? [] : [babel({ presets: [reactCompilerPreset()] })]),
      {
        name: "app-metadata",
        // La API vive en otro dominio: abrir la conexión (DNS, TCP y TLS)
        // mientras se descarga el JavaScript, y no hasta la primera llamada.
        // Sin `crossorigin`: las llamadas llevan cookies (conexión con
        // credenciales).
        transformIndexHtml() {
          return [
            {
              tag: "link",
              attrs: { rel: "preconnect", href: publicEnv.VITE_API_ORIGIN },
              injectTo: "head-prepend",
            },
          ];
        },
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.headers["next-action"] !== undefined) {
              res.statusCode = 400;
              res.end();
              return;
            }
            const pathname = req.url?.split("?")[0];
            const body =
              pathname === "/manifest.webmanifest"
                ? manifest()
                : ["/deployment-version.json", "/api/deployment-version"].includes(pathname ?? "")
                  ? { version }
                  : null;
            if (!body) return next();
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Cache-Control", "no-store");
            res.end(JSON.stringify(body));
          });
        },
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "manifest.webmanifest",
            source: JSON.stringify(manifest()),
          });
          this.emitFile({
            type: "asset",
            fileName: "deployment-version.json",
            source: JSON.stringify({ version }),
          });
          // CSP con los orígenes de este ambiente; la envía scripts/serve.mjs.
          this.emitFile({
            type: "asset",
            fileName: SECURITY_HEADERS_FILE,
            source: JSON.stringify(
              securityHeaders({
                apiUrl: publicEnv.VITE_API_URL,
                apiOrigin: publicEnv.VITE_API_ORIGIN,
                openObserveSite: publicEnv.VITE_OPENOBSERVE_SITE,
              }),
            ),
          });
        },
        // Service worker (scripts/service-worker.mjs): en writeBundle el bundle
        // ya tiene todos los assets (JS, CSS y fuentes) con su nombre final.
        writeBundle(options, bundle) {
          if (!options.dir) return;
          writeFileSync(
            join(options.dir, SERVICE_WORKER_FILE),
            buildServiceWorker({ version, assets: serviceWorkerAssets(Object.keys(bundle)) }),
          );
        },
      },
    ]),
    define: Object.fromEntries(
      Object.entries(publicEnv).map(([key, value]) => [
        `import.meta.env.${key}`,
        JSON.stringify(value),
      ]),
    ),
    resolve: {
      alias: [
        {
          find: "highcharts/es-modules/masters/highcharts.src.js",
          replacement: fileURLToPath(
            new URL("./node_modules/highcharts/esm/highcharts.src.js", import.meta.url),
          ),
        },
        ...Object.entries(tsconfig.compilerOptions.paths).map(([key, values]) => ({
          find: key.replace(/\/\*$/, ""),
          replacement: fileURLToPath(new URL(values[0].replace(/\/\*$/, ""), import.meta.url)),
        })),
      ],
    },
    build: {
      outDir: process.env.VITE_BUILD_OUT_DIR ?? "dist",
      target: "es2022",
      // "hidden": genera los .map sin el comentario sourceMappingURL en el JS.
      // El deploy los sube a OpenObserve (stack traces legibles en RUM) y los
      // saca de dist: antes se publicaban con todo el código fuente.
      // El build de pruebas (--mode development, dist.e2e) sí los enlaza: el
      // coverage de Playwright los necesita para llevar el JS a app/.
      sourcemap: mode === "development" ? true : "hidden",
      rolldownOptions: {
        output: {
          // Separar librerías pesadas sin arrastrar dependencias compartidas
          // (`includeDependenciesRecursively: false`): evita que Highcharts se
          // pegue a PeriodFilter y que librerías lazy entren al entry bundle.
          codeSplitting: {
            includeDependenciesRecursively: false,
            groups: [
              // Highcharts se deja al grafo natural de Rolldown: forzar todos sus
              // submódulos ESM en un solo grupo altera el orden de registro de
              // clases (p. ej. indicators.src.js antes de la clase base).
              // jsPDF, svg2pdf.js y html2canvas tampoco van en un grupo: sin sus
              // dependencias quedaba un ciclo pdf-export <-> svg2pdf y, según el
              // orden de carga, html2canvas llegaba sin inicializar ("s is not a
              // function") y el PDF del mapa de calor fallaba. Ya son import() dinámicos.
              {
                name: "fullcalendar",
                test: /[\\/]node_modules[\\/]@fullcalendar[\\/]/,
              },
              {
                name: "mui-x-date-pickers",
                test: /[\\/]node_modules[\\/]@mui[\\/]x-date-pickers[\\/]/,
              },
            ],
          },
        },
      },
    },
    test: {
      include: ["e2e/unit/**/*.spec.ts"],
      environment: "node",
      // pnpm test:e2e:coverage suma el coverage unitario al reporte (ver el setup).
      setupFiles: process.env.UNIT_COVERAGE === "1" ? ["e2e/unit/coverage-setup.ts"] : [],
    },
    lint: {
      plugins: ["typescript", "react", "jsx-a11y"],
      options: { typeAware: true, typeCheck: true },
      ignorePatterns: [
        "dist/**",
        "dist.*/**",
        "coverage/**",
        "playwright-report/**",
        "test-results/**",
        "pnpm-lock.yaml",
        ".agents/**",
        ".claude/**",
        "AGENTS.md",
      ],
      rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "warn" },
    },
    fmt: {
      ignorePatterns: [
        // Generados por `pnpm bones`, un hueso por renglón.
        "**/*.bones.json",
        "dist/**",
        "dist.*/**",
        "coverage/**",
        "playwright-report/**",
        "test-results/**",
        "pnpm-lock.yaml",
        ".agents/**",
        ".claude/**",
        "AGENTS.md",
      ],
    },
  };
});

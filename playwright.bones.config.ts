import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

/**
 * `pnpm bones`: genera los `*.bones.json` de los esqueletos a la medida
 * (e2e/bones/capture.bones.ts). Mismos requisitos que las e2e: API en modo
 * dev y el puerto 3000 libre.
 */
export default defineConfig({
  ...base,
  testDir: "./e2e/bones",
  testMatch: "**/*.bones.ts",
  testIgnore: [],
  reporter: [["list"]],
});

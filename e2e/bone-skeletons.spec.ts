import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import {
  BONE_FIELDS,
  BONE_TARGETS,
  type BoneTarget,
  boneViewport,
  routeBoneTarget,
} from "./support/bones";

// Esqueletos a la medida (BoneSkeleton): mientras carga, cada texto, campo y
// botón tiene su hueso donde va a quedar. Se compara con la pantalla real,
// con los mismos datos que la captura. Si falla tras cambiar el diseño de
// la pantalla: `pnpm bones` (ver e2e/bones/capture.bones.ts).

// Lo que se compara hueso con hueso; los textos solo por su inicio y alto
// (el hueso mide el texto, la caja puede ser más ancha). Un campo es un solo
// hueso: los botones dentro de él (p. ej. limpiar) no tienen el suyo.
const CHECKED = {
  boxes: `button:not(:is(${BONE_FIELDS}) *), ${BONE_FIELDS}`,
  texts: "h1, h2",
};

// Tolerancia en px (redondeo de la captura y de los %).
const TOLERANCE = 2;

type Rect = { x: number; y: number; width: number; height: number };

// La respuesta del registro queda detenida hasta `release`: mientras, el
// esqueleto.
const holdRecord = async (page: Page, target: BoneTarget) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await routeBoneTarget(page, target, held);
  return release;
};

// Posiciones relativas al contenedor del esqueleto.
const relativeRects = (container: Locator, selector: string) =>
  container.evaluate((root, selector) => {
    const origin = root.getBoundingClientRect();
    return [...root.querySelectorAll(selector)]
      .map((node) => node.getBoundingClientRect())
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ x, y, width, height }) => ({ x: x - origin.x, y: y - origin.y, width, height }));
  }, selector);

const near = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE;

for (const width of [360, 1200]) {
  test.describe(`esqueletos a la medida en ${width}px`, () => {
    test.use(boneViewport(width));

    for (const target of BONE_TARGETS) {
      test(`${target.name}: el esqueleto coincide con la pantalla`, async ({ page }) => {
        const release = await holdRecord(page, target);
        await page.goto(target.path);

        const loading = page.getByRole("status", { name: "Cargando…" });
        await expect(loading).toBeVisible();
        await expect(page.getByRole("progressbar")).toHaveCount(0);
        const skeleton = loading.locator(`[data-boneyard="${target.name}"]`);
        const bones: Rect[] = await relativeRects(skeleton, "[data-boneyard-bone]");
        expect(bones.length).toBeGreaterThan(0);
        const skeletonHeight = (await skeleton.boundingBox())!.height;

        release();
        await target.ready(page);
        await expect(loading).toHaveCount(0);
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        const content = page.locator(`[data-boneyard="${target.name}"]`);

        // Al llegar los datos la página no salta.
        const contentHeight = (await content.boundingBox())!.height;
        expect(Math.abs(contentHeight - skeletonHeight), "alto del esqueleto").toBeLessThanOrEqual(
          TOLERANCE,
        );

        const boxes = await relativeRects(content, CHECKED.boxes);
        const texts = await relativeRects(content, CHECKED.texts);
        expect(boxes.length + texts.length).toBeGreaterThan(0);
        for (const box of boxes) {
          expect(
            bones.some(
              (bone) =>
                near(bone.x, box.x) &&
                near(bone.y, box.y) &&
                near(bone.width, box.width) &&
                near(bone.height, box.height),
            ),
            `hueso para ${JSON.stringify(box)}`,
          ).toBe(true);
        }
        for (const text of texts) {
          expect(
            bones.some(
              (bone) =>
                near(bone.x, text.x) && near(bone.y, text.y) && near(bone.height, text.height),
            ),
            `hueso para el texto ${JSON.stringify(text)}`,
          ).toBe(true);
        }
      });
    }
  });
}

test.describe("color de los huesos", () => {
  for (const [colorScheme, opacity] of [
    ["light", "0.11"],
    ["dark", "0.13"],
  ] as const) {
    test(`sigue el tema ${colorScheme === "light" ? "claro" : "oscuro"}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      const [target] = BONE_TARGETS;
      const release = await holdRecord(page, target);
      await page.goto(target.path);

      // El del Skeleton de MUI: texto del tema con transparencia, no los
      // grises fijos de boneyard.
      const bone = page.locator("[data-boneyard-bone]").first();
      await expect(bone).toHaveCSS("background-color", new RegExp(`, ${opacity}\\)$`));
      const [red] = (await bone.evaluate((node) => getComputedStyle(node).backgroundColor))
        .match(/\d+/g)!
        .map(Number);
      expect(colorScheme === "dark" ? red > 128 : red < 128).toBe(true);
      release();
    });
  }
});

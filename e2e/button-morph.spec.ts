import type { Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { pickOption } from "./support/ui";

// Morph: al guardar, el botón se convierte en el indicador de carga (un
// círculo de su alto, al centro) sin mover nada alrededor, y si hay un error
// vuelve a su forma. Con "reducir movimiento" cambia sin animar. Se usa el
// formulario de procesos; el alta se retiene y termina en error (no escribe).

interface MorphRecord {
  to: string;
  duration: number;
}

const trackMorphs = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __morphs: MorphRecord[] };
    w.__morphs = [];
    const { animate } = Element.prototype as { animate: Element["animate"] & ThisType<Element> };
    Element.prototype.animate = function (this: Element, keyframes, options) {
      if (typeof options === "object" && options.id === "button-morph") {
        const frames = keyframes as Keyframe[];
        w.__morphs.push({
          to: String(frames.at(-1)?.clipPath).includes("calc") ? "círculo" : "botón",
          duration: Number(options.duration),
        });
      }
      return animate.call(this, keyframes, options);
    };
  });

const morphs = (page: Page) =>
  page.evaluate(() => (window as unknown as { __morphs: MorphRecord[] }).__morphs);

/** Retiene el alta del proceso; al soltarla responde con un error de campo. */
const holdCreate = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/v1/processes", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.fulfill({
      status: 400,
      json: {
        statusCode: 400,
        code: "VALIDATION_FAILED",
        message: "Revisa 1 campo: Nombre.",
        error: "Bad Request",
        errors: { name: "Debe tener máximo 5 caracteres." },
      },
    });
  });
  return release;
};

const openForm = async (page: Page) => {
  await trackMorphs(page);
  const release = await holdCreate(page);
  await page.goto("/processes/form");
  await page.getByLabel("Nombre").fill("E2E nombre largo");
  await pickOption(page, "Planta");
  return release;
};

const save = (page: Page) => page.getByRole("button", { name: "Guardar" });

test.describe("El botón se vuelve el indicador de carga", () => {
  test("se vuelve círculo sin mover nada y, con error, regresa", async ({ page }) => {
    const release = await openForm(page);
    const before = (await save(page).boundingBox())!;
    const cancel = (await page.getByRole("button", { name: "Cancelar" }).boundingBox())!;

    await save(page).click();
    // Sigue llamándose "Guardar" y muestra el indicador.
    await expect(save(page).getByRole("progressbar")).toBeVisible();
    await expect.poll(() => morphs(page)).toEqual([{ to: "círculo", duration: 220 }]);
    // Recortado: un círculo de su alto, al centro.
    await expect
      .poll(() => save(page).evaluate((button) => getComputedStyle(button).clipPath))
      .toBe(`inset(0px calc(50% - ${before.height / 2}px) round ${before.height / 2}px)`);
    // Conserva su lugar y Cancelar no se mueve.
    expect(await save(page).boundingBox()).toEqual(before);
    expect(await page.getByRole("button", { name: "Cancelar" }).boundingBox()).toEqual(cancel);

    release();
    await expect(page.getByText("Debe tener máximo 5 caracteres.")).toBeVisible();
    await expect
      .poll(() => morphs(page))
      .toEqual([
        { to: "círculo", duration: 220 },
        { to: "botón", duration: 220 },
      ]);
    // De vuelta, sin recorte.
    await expect
      .poll(() => save(page).evaluate((button) => getComputedStyle(button).clipPath))
      .toBe("none");
  });

  test("con 'reducir movimiento' cambia sin animar", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const release = await openForm(page);
    await save(page).click();
    await expect(save(page).getByRole("progressbar")).toBeVisible();
    await expect.poll(() => morphs(page)).toEqual([{ to: "círculo", duration: 0 }]);
    release();
    await expect(page.getByText("Debe tener máximo 5 caracteres.")).toBeVisible();
  });
});

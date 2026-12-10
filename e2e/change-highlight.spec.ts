import type { Page } from "@playwright/test";

import { captureWrites } from "./support/api";
import { expect, test } from "./support/fixtures";
import { emphases, toast, trackEmphasis, trackPageErrors } from "./support/ui";

// Change blindness: al volver de un formulario, la lista no decía cuál
// registro se acababa de guardar. Ahora lo creado entra con "pop" y lo
// editado destella; si quedó fuera de la vista, se lleva a ella. (Las
// acciones sobre un hallazgo: hallazgos-actions.spec.ts; cada catálogo:
// catalogs.spec.ts.)

/** Id del primer registro de la lista (encabezado de fila o tarjeta). */
const firstId = async (page: Page) => {
  const key = page.locator("[data-row-key]").first();
  await expect(key).toBeVisible();
  return (await key.getAttribute("data-row-key"))!;
};

test("lo recién creado se enfatiza con «pop» al volver a la lista", async ({ page }) => {
  const errors = trackPageErrors(page);
  // Criterios: su lista no se filtra por la planta elegida en el formulario.
  await page.goto("/main-types");
  // El API respondería con el registro nuevo: se simula con uno que ya está
  // en la lista (las escrituras no llegan a la base).
  const id = await firstId(page);
  await captureWrites(page, { respond: ({ body }) => ({ ...(body as object), id: Number(id) }) });
  await trackEmphasis(page);

  await page.goto("/main-types/form");
  await page.getByLabel("Nombre").fill("E2E criterio (no se guarda)");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(toast(page, "Criterio creado correctamente")).toBeVisible();
  await expect(page).toHaveURL(/\/main-types$/);

  await expect
    .poll(() => emphases(page))
    .toEqual([{ target: id, pop: true, whileEntering: false }]);
  expect(errors).toEqual([]);
});

test("volver a la lista sin guardar no enfatiza nada", async ({ page }) => {
  await trackEmphasis(page);
  await page.goto("/zones");
  await page.getByRole("button", { name: "Editar" }).first().click();
  await expect(page).toHaveURL(/\/zones\/form\?id=/);
  await expect(page.getByLabel("Nombre")).toHaveValue(/\S/);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(/\/zones$/);
  await expect(page.locator("[data-row-key]").first()).toBeVisible();
  // Lo que tarda en enfatizar si hubiera algo (entrada de la pantalla + un cuadro).
  await page.waitForTimeout(1500);
  expect(await emphases(page)).toEqual([]);
});

test.describe("en celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("la tarjeta editada destella al volver", async ({ page }) => {
    await captureWrites(page);
    await trackEmphasis(page);
    await page.goto("/zones");
    const id = await firstId(page);
    await page.locator(`[data-row-key="${id}"]`).getByRole("button", { name: "Editar" }).click();
    await expect(page).toHaveURL(new RegExp(`/zones/form\\?id=${id}`));
    await expect(page.getByLabel("Nombre")).toHaveValue(/\S/);
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(toast(page, "Lugar actualizado correctamente")).toBeVisible();

    await expect
      .poll(() => emphases(page))
      .toEqual([{ target: id, pop: false, whileEntering: false }]);
    // Es la tarjeta (li), no algo dentro de ella.
    await expect(page.locator(`li[data-row-key="${id}"]`)).toBeVisible();
  });
});

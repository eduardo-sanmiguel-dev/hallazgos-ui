import type { Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { waitForPageEnter } from "./support/ui";

// Origin awareness: los diálogos crecen desde donde se tocó y se encogen
// hacia el mismo punto al cerrar; abiertos con teclado, desde el centro. Con
// "reducir movimiento", solo el fundido. Se usa la confirmación de eliminar
// un usuario (se cancela: no se escribe nada).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

interface OriginRecord {
  phase: "enter" | "exit";
  origin: string;
}

/** Anota, desde la carga, cada animación de origen de un diálogo. */
const trackDialogOrigins = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __origins: OriginRecord[] };
    w.__origins = [];
    const { animate } = Element.prototype as { animate: Element["animate"] & ThisType<Element> };
    Element.prototype.animate = function (this: Element, keyframes, options) {
      if (typeof options === "object" && options.id === "dialog-origin") {
        const first = Array.isArray(keyframes) ? keyframes[0] : undefined;
        w.__origins.push({
          phase: first?.transform === "none" ? "exit" : "enter",
          origin: (this as HTMLElement).style.transformOrigin,
        });
      }
      return animate.call(this, keyframes, options);
    };
  });

const origins = (page: Page) =>
  page.evaluate(() => (window as unknown as { __origins: OriginRecord[] }).__origins);

const openUsers = async (page: Page) => {
  await trackDialogOrigins(page);
  await page.goto("/users");
  await expect(page.getByRole("button", { name: "Eliminar" }).first()).toBeVisible();
  await waitForPageEnter(page);
};

test.describe("Diálogos desde donde se tocan", () => {
  test("crece desde el botón tocado y se encoge hacia él al cerrar", async ({ page }) => {
    await openUsers(page);
    const remove = page.getByRole("button", { name: "Eliminar" }).first();
    const box = (await remove.boundingBox())!;
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);

    await page.touchscreen.tap(x, y);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect.poll(() => origins(page)).toEqual([{ phase: "enter", origin: `${x}px ${y}px` }]);

    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    expect((await origins(page)).at(-1)).toEqual({ phase: "exit", origin: `${x}px ${y}px` });
  });

  test("abierto con el teclado crece desde el centro", async ({ page }) => {
    await openUsers(page);
    await page.getByRole("button", { name: "Eliminar" }).first().focus();
    // Sin toques recientes: el último fue hace más de un segundo (o ninguno).
    await page.waitForTimeout(1100);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(() => origins(page)).toEqual([{ phase: "enter", origin: "" }]);
  });

  test("con 'reducir movimiento' solo se funde, sin crecer", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openUsers(page);
    await page.getByRole("button", { name: "Eliminar" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await origins(page)).toEqual([]);
  });
});

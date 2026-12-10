import type { Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { steadyTouchClock, touchDrag, waitForPageEnter } from "./support/ui";

// Fling en el menú de celular: antes solo se cerraba con la X o tocando
// fuera; ahora sigue al dedo y, lanzado, sale aunque no llegue a la mitad.

// MUI mide la velocidad entre movimientos con `performance.now()`: con un
// reloj fijo por movimiento (steadyTouchClock) el resultado no depende de la
// carga de la máquina. Las esperas solo separan los movimientos en cuadros
// distintos (Chrome junta los del mismo cuadro). 4 tramos de 22 px a 16 ms
// son ~1400 px/s; a 60 ms, ~370 px/s (bajo el umbral de 450).
const FLING = { steps: 4, stepMs: 20 };

/** La app ya cargó (sin el esqueleto de arranque). */
const ready = async (page: Page) => {
  await page.goto("/dashboard");
  await waitForPageEnter(page);
  await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
  await expect(page.locator("#app-shell")).toHaveCount(0);
};

const nav = (page: Page) => page.getByRole("navigation", { name: "Menú principal" });

const openMenu = async (page: Page) => {
  await ready(page);
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(nav(page)).toBeVisible();
  // Que termine de entrar antes de tomarlo.
  await page.waitForTimeout(400);
};

test.describe("Menú en celular: lanzar para cerrar", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("lanzado a la izquierda se cierra aunque no llegue a la mitad", async ({ page }) => {
    await steadyTouchClock(page, 16);
    await openMenu(page);
    await touchDrag(page, { x: 200, y: 500 }, { x: 112, y: 505 }, FLING);
    await expect(nav(page)).toBeHidden();
  });

  test("arrastrado lento la misma distancia, regresa", async ({ page }) => {
    await steadyTouchClock(page, 60);
    await openMenu(page);
    await touchDrag(page, { x: 200, y: 500 }, { x: 112, y: 505 }, FLING);
    await page.waitForTimeout(500);
    await expect(nav(page)).toBeVisible();
    // Regresó a su lugar (no quedó a medias).
    const box = (await page.locator(".MuiDrawer-paper").boundingBox())!;
    expect(box.x).toBe(0);
  });

  test("no se abre desde el borde: ahí el gesto es 'atrás' del sistema", async ({ page }) => {
    await ready(page);
    // Sin franja de arrastre en el borde; se abre con el botón.
    await expect(page.locator("[class*=PrivateSwipeArea]")).toHaveCount(0);
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(nav(page)).toBeVisible();
  });
});

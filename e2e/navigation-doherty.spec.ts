import type { Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { trackPageErrors } from "./support/ui";

// Doherty: abrir una pantalla tardaba ~435 ms la mitad de las veces y más de
// 1 s una de cada cuatro (RUM), sin nada que lo dijera hasta el aviso de los
// 4 s. Ahora la opción elegida se marca al instante, una barra delgada avisa
// desde los 150 ms y el código de la pantalla se descarga en cuanto hay
// intención de abrirla.

const menu = (page: Page) => page.getByRole("navigation", { name: "Menú principal" });
const navBar = (page: Page) => page.getByRole("progressbar", { name: "Abriendo la pantalla" });

/** Código de pantallas (page-*.js) pedido desde ahora. */
const trackPageChunks = (page: Page) => {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (/\/assets\/page-[^/]+\.js$/.test(new URL(request.url()).pathname)) urls.push(request.url());
  });
  return urls;
};

/** Retiene el JS nuevo hasta que la prueba lo suelte. */
const holdAssets = async (page: Page) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/assets/*.js", async (route) => {
    await held;
    await route.fallback();
  });
  return release;
};

/** Registra si la barra aparece en algún momento (aunque sea un instante). */
const watchNavBar = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { navBarSeen: boolean };
    w.navBarSeen = false;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Abriendo la pantalla"]')) w.navBarSeen = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
const navBarSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { navBarSeen: boolean }).navBarSeen);

test.describe("Navegación en escritorio", () => {
  test("al pasar el mouse se descarga la pantalla; al elegirla se marca y la barra avisa", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await page.goto("/processes");
    await expect(page.getByRole("button", { name: "Crear proceso", exact: true })).toBeVisible();
    const dashboard = menu(page).getByRole("button", { name: "Dashboard", exact: true });
    const chunks = trackPageChunks(page);
    const release = await holdAssets(page);

    // Intención: con solo pasar el mouse ya se pide su código.
    await dashboard.hover();
    await expect.poll(() => chunks.length).toBe(1);

    // Elegida: marcada al instante, aunque la pantalla siga descargándose.
    await dashboard.click();
    await expect(dashboard).toHaveClass(/Mui-selected/);
    await expect(page).toHaveURL(/\/processes$/);
    await expect(navBar(page)).toBeVisible();

    release();
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard de hallazgos" }),
    ).toBeVisible();
    await expect(navBar(page)).toHaveCount(0);
    // La descarga del mouse fue la que usó la navegación: ninguna otra.
    expect(chunks).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("con el teclado, enfocar la opción también la descarga", async ({ page }) => {
    await page.goto("/processes");
    await expect(page.getByRole("button", { name: "Crear proceso", exact: true })).toBeVisible();
    const chunks = trackPageChunks(page);
    await menu(page).getByRole("button", { name: "Dashboard", exact: true }).focus();
    await expect.poll(() => chunks.length).toBe(1);
  });

  test("una pantalla que abre de inmediato no muestra la barra", async ({ page }) => {
    await page.goto("/processes");
    const create = page.getByRole("button", { name: "Crear proceso", exact: true });
    await expect(create).toBeVisible();
    await create.click();
    await expect(page.getByRole("heading", { level: 1, name: "Nuevo proceso" })).toBeVisible();

    // Volver: su código ya está; abre antes de los 150 ms.
    await watchNavBar(page);
    await page.goBack();
    await expect(create).toBeVisible();
    expect(await navBarSeen(page)).toBe(false);
  });
});

test.describe("Navegación en celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("las pantallas de la barra inferior se descargan solas y abren sin esperar", async ({
    page,
  }) => {
    const chunks = trackPageChunks(page);
    await page.goto("/hallazgos");
    const nav = page.getByRole("navigation", { name: "Accesos rápidos" });
    await expect(nav).toBeVisible();

    // Con el teléfono libre: Gemba Walk, EPP y el formulario de "Nuevo".
    await expect.poll(() => chunks.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(4);
    const before = chunks.length;

    await watchNavBar(page);
    await nav.getByRole("link", { name: "Gemba Walk" }).click();
    await expect(nav.getByRole("link", { name: "Gemba Walk" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page).toHaveURL(/\/gemba-walk/);
    // Ya estaba descargada: no se pidió de nuevo ni hizo falta la barra.
    expect(chunks.length).toBe(before);
    expect(await navBarSeen(page)).toBe(false);
  });

  test("al tocar una opción, esta se marca antes de que la pantalla termine de abrir", async ({
    page,
  }) => {
    // Sin tiempo libre para descargarla antes: la descarga empieza con el
    // toque, y se retiene.
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await page.goto("/hallazgos");
    const nav = page.getByRole("navigation", { name: "Accesos rápidos" });
    await expect(nav).toBeVisible();
    const release = await holdAssets(page);
    const epp = nav.getByRole("link", { name: "EPP" });
    await epp.tap();
    await expect(epp).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Hallazgos" })).not.toHaveAttribute("aria-current");
    await expect(navBar(page)).toBeVisible();
    release();
    await expect(page).toHaveURL(/\/epp$/);
    await expect(navBar(page)).toHaveCount(0);
  });
});

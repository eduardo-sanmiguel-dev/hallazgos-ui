import type { Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { trackPageErrors } from "./support/ui";

// Esqueleto de la carga inicial (index.html + public/app-shell.js): antes, la
// página quedaba en blanco ~1.4 s la mitad de las veces (RUM, p95 4.7 s)
// mientras bajaba el JavaScript y se verificaba la sesión. Ahora el marco de
// la app se pinta de inmediato, con el tema de la persona, y la app lo quita
// al mostrar su primera pantalla.

const shell = (page: Page) => page.getByRole("status", { name: "Cargando la aplicación" });

/** Retiene el JavaScript de la app hasta que la prueba lo suelte. */
const holdAppScripts = async (page: Page) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/assets/*.js", async (route) => {
    await held;
    await route.fallback();
  });
  return release;
};

/** Abre la ruta sin esperar al JavaScript (lo retenido no deja terminar la carga). */
const openHeld = async (page: Page, path: string) => {
  const release = await holdAppScripts(page);
  await page.goto(path, { waitUntil: "commit" });
  await expect(shell(page)).toBeVisible();
  return release;
};

const cspViolations = (page: Page) => {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) messages.push(message.text());
  });
  return messages;
};

test.describe("Esqueleto de la carga inicial", () => {
  test("pinta el marco con menú lateral antes del JavaScript y la app lo quita al cargar", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    const csp = cspViolations(page);
    const release = await openHeld(page, "/hallazgos");

    await expect(page.locator("#app-shell .shell-header")).toBeVisible();
    await expect(page.locator("#app-shell .shell-rail")).toBeVisible();
    await expect(page.locator("#app-shell .shell-bottom-nav")).toBeHidden();
    await expect(page.locator("#app-shell .shell-public")).toBeHidden();
    const header = await page.locator("#app-shell .shell-header").boundingBox();
    expect((await page.locator("#app-shell .shell-rail").boundingBox())?.width).toBe(72);

    release();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Mismo alto que la barra superior real (sin salto al cambiar).
    expect((await page.locator("header").first().boundingBox())?.height).toBe(header?.height);
    await expect(shell(page)).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-shell-theme");
    await expect(page.locator("html")).not.toHaveAttribute("data-shell");
    expect(errors).toEqual([]);
    expect(csp).toEqual([]);
  });

  test("sigue a la vista mientras se verifica la sesión (antes, una barra sobre blanco)", async ({
    page,
  }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked = false;
    await page.route("**/api/v1/users/get-information-current-user", async (route) => {
      asked = true;
      await held;
      await route.fallback();
    });
    await page.goto("/hallazgos", { waitUntil: "commit" });

    await expect.poll(() => asked).toBe(true);
    await expect(shell(page)).toBeVisible();
    await expect(page.locator("#root").getByRole("progressbar")).toHaveCount(0);

    release();
    await expect(shell(page)).toHaveCount(0);
  });

  test("en modo oscuro elegido se pinta oscuro aunque el sistema esté en claro", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => localStorage.setItem("colorMode", "dark"));
    const release = await openHeld(page, "/hallazgos");

    await expect(shell(page)).toHaveCSS("background-color", "rgb(33, 33, 33)");
    await expect(page.locator("#app-shell .shell-header")).toHaveCSS(
      "background-color",
      "rgb(18, 18, 18)",
    );
    release();
  });

  test("con el tema del sistema en oscuro y sin elegir, también", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    const release = await openHeld(page, "/hallazgos");
    await expect(shell(page)).toHaveCSS("background-color", "rgb(33, 33, 33)");
    release();
  });

  test("con movimiento reducido los huesos no pulsan", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const release = await openHeld(page, "/hallazgos");
    await expect(page.locator("#app-shell .shell-title")).toHaveCSS("animation-name", "none");
    release();
  });

  test("las páginas públicas muestran solo la tarjeta, sin el marco de la app", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const release = await openHeld(page, "/privacy");
    await expect(page.locator("#app-shell .shell-public-card")).toBeVisible();
    await expect(page.locator("#app-shell .shell-header")).toBeHidden();
    // Cabe en la pantalla (sin cortarse a los lados).
    const card = await page.locator("#app-shell .shell-public-card").boundingBox();
    expect(card!.x).toBeGreaterThanOrEqual(0);
    expect(card!.x + card!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    release();
    await expect(shell(page)).toHaveCount(0);
  });

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("barra inferior en lugar del menú lateral, como el layout", async ({ page }) => {
      const release = await openHeld(page, "/hallazgos");
      const nav = page.locator("#app-shell .shell-bottom-nav");
      await expect(nav).toBeVisible();
      await expect(page.locator("#app-shell .shell-rail")).toBeHidden();
      const header = await page.locator("#app-shell .shell-header").boundingBox();
      const box = await nav.boundingBox();
      expect(box!.y + box!.height).toBe(844);
      release();
      await expect(shell(page)).toHaveCount(0);
      expect((await page.locator("header").first().boundingBox())?.height).toBe(header?.height);
    });

    test("en un formulario no hay barra inferior", async ({ page }) => {
      const release = await openHeld(page, "/hallazgos/form");
      await expect(page.locator("#app-shell .shell-header")).toBeVisible();
      await expect(page.locator("#app-shell .shell-bottom-nav")).toBeHidden();
      release();
    });
  });
});

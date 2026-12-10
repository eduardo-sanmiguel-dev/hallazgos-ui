import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import { openFilters, pressAndRelease } from "./support/ui";

// Navegación inferior en celular (A8). Los accesos salen de la misma regla
// que el menú (canAccessPath): nunca muestra algo que diga "sin acceso".

const nav = (page: Page) => page.getByRole("navigation", { name: "Accesos rápidos" });

const asUser = async (
  page: Page,
  {
    email,
    role = "General",
    observer = false,
    eppAccess = false,
    hdsOnly = false,
  }: {
    email: string;
    role?: string;
    observer?: boolean;
    eppAccess?: boolean;
    hdsOnly?: boolean;
  },
) => {
  await mockGet(page, "/users/get-information-current-user", {
    id: 7401,
    name: "E2E Barra",
    email,
    role,
    isActive: true,
    manufacturingPlants: [{ id: 1, name: "Planta" }],
    zones: [],
    eppAccess,
    hdsOnly,
  });
  await mockGet(page, "/gemba-walk/walks/access", { isObserver: observer });
};

// El indicador de Next.js y el botón de React Query Devtools (solo en modo
// dev, abajo a la izquierda) tapan el primer acceso. En producción no existen.
const hideDevOverlays = (page: Page) =>
  page.addStyleTag({
    content: "nextjs-portal, .tsqd-parent-container { display: none !important; }",
  });

/** Etiquetas de los accesos de izquierda a derecha, sin el botón central. */
const destinations = (page: Page) =>
  nav(page)
    .getByRole("link")
    .filter({ hasNotText: /^$/ })
    .evaluateAll((links) =>
      links
        .filter((link) => link.getAttribute("aria-label") !== "Nuevo hallazgo")
        .map((link) => link.textContent?.trim()),
    );

test.describe("Navegación inferior en celular", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  const ROLES = [
    {
      name: "administrador",
      // El API siempre responde "observador" para el administrador.
      user: {
        email: "e2e-admin@example.com",
        role: "Administrador",
        observer: true,
      },
      expected: ["Hallazgos", "Gemba Walk", "EPP"],
    },
    {
      name: "usuario general observador de Gemba Walk",
      user: { email: "e2e-general@example.com", observer: true },
      expected: ["Dashboard", "Hallazgos", "Gemba Walk"],
    },
    {
      name: "usuario general o supervisor",
      user: { email: "e2e-general@example.com", role: "Supervisor" },
      expected: ["Dashboard", "Hallazgos"],
    },
    {
      name: "usuario solo-EPP",
      // El API calcula eppAccess (correo autorizado para EPP).
      user: { email: "epp@example.com", role: "Supervisor", eppAccess: true },
      expected: ["Hallazgos", "EPP", "Extintores"],
    },
  ];

  for (const { name, user, expected } of ROLES) {
    test(`${name}: sus accesos abren sin "sin acceso"`, async ({ page }) => {
      // Abre hasta 3 módulos; en modo dev cada uno se compila la primera vez.
      test.setTimeout(120_000);
      await asUser(page, user);
      await page.goto("/hallazgos");
      await hideDevOverlays(page);
      await expect(nav(page)).toBeVisible();
      await expect.poll(() => destinations(page)).toEqual(expected);
      await expect(nav(page).getByRole("link", { name: "Nuevo hallazgo" })).toBeVisible();

      for (const label of expected) {
        await nav(page).getByRole("link", { name: label }).click();
        await expect(nav(page).getByRole("link", { name: label })).toHaveAttribute(
          "aria-current",
          "page",
        );
        await expect(page.getByText("No tienes acceso a esta sección")).toHaveCount(0);
      }
    });
  }

  test("el usuario solo-HDS no tiene barra", async ({ page }) => {
    await asUser(page, { email: "e2e-hds@example.com", hdsOnly: true });
    await page.goto("/hds");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(nav(page)).toHaveCount(0);
  });

  test("Nuevo hallazgo va al centro, destacado, y lleva al formulario sin barra", async ({
    page,
  }) => {
    await page.goto("/hallazgos");
    const create = nav(page).getByRole("link", { name: "Nuevo hallazgo" });
    await expect(create).toBeVisible();

    const box = (await create.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - 390 / 2)).toBeLessThanOrEqual(2);
    // Más grande que un acceso normal y sobresale de la barra.
    const navBox = (await nav(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(56);
    expect(box.y).toBeLessThan(navBox.y);

    await create.click();
    await expect(page).toHaveURL(/\/hallazgos\/form$/);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(nav(page)).toHaveCount(0);
  });

  test("se oculta mientras se escribe en un campo", async ({ page }) => {
    await page.goto("/users");
    await openFilters(page);
    await expect(nav(page)).toBeVisible();

    const field = page.getByRole("textbox").first();
    await field.focus();
    await expect(nav(page)).toBeHidden();

    await field.blur();
    await expect(nav(page)).toBeVisible();
  });

  test("al salir de un campo no reaparece bajo el dedo: el toque llega al botón", async ({
    page,
  }) => {
    // Con el foco en un campo la barra se oculta. Tocar un botón al pie le
    // pasa el foco en el pointerdown; si la barra volvía en ese instante, el
    // pointerup caía en ella y el toque se perdía (e2e de EPP en celular,
    // intermitentes con carga). Aquí la pausa entre bajar y soltar es fija.
    await page.goto("/users");
    await hideDevOverlays(page);
    await openFilters(page);
    const buttons = page.getByRole("button", { name: "Eliminar" });
    await expect(buttons.first()).toBeVisible();

    await page.getByRole("textbox").first().focus();
    await expect(nav(page)).toBeHidden();
    // Sin transiciones a medias (el panel de filtros que se abre): si no, lo
    // medido se mueve antes de tocarlo.
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))),
    );
    // Un botón de más abajo, llevado a la franja que ocupa la barra.
    const navTop = page.viewportSize()!.height - 65;
    const tops = await buttons.evaluateAll((all) =>
      all.map((button) => button.getBoundingClientRect().top),
    );
    const remove = buttons.nth(tops.findIndex((top) => top > navTop + 10));
    await remove.evaluate((button, y) => {
      const main = button.closest("main")!;
      main.scrollBy(0, button.getBoundingClientRect().top - y);
    }, navTop + 10);
    const box = (await remove.boundingBox())!;
    expect(box.y).toBeGreaterThan(navTop);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // Lo que hay en el punto del toque es el botón (la barra está oculta).
    expect(
      await remove.evaluate(
        (button, [px, py]) => button.contains(document.elementFromPoint(px, py)),
        [x, y],
      ),
    ).toBe(true);

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await expect(nav(page)).toBeHidden();
    await page.mouse.up();

    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("un diálogo abierto queda por encima y la cubre", async ({ page }) => {
    await page.goto("/users");
    await hideDevOverlays(page);
    await expect(nav(page)).toBeVisible();
    const box = (await nav(page).boundingBox())!;
    const isNavOnTop = () =>
      page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x, y)?.closest('nav[aria-label="Accesos rápidos"]'),
        [box.x + box.width * 0.85, box.y + box.height / 2],
      );
    expect(await isNavOnTop()).toBe(true);

    await page.getByRole("button", { name: "Eliminar" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await isNavOnTop()).toBe(false);
  });

  test("el contenido no queda debajo de la barra", async ({ page }) => {
    await page.goto("/users");
    await expect(nav(page)).toBeVisible();
    const main = page.locator("main");
    await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const copyright = page.getByText(/Copyright ©/);
    const textBox = (await copyright.boundingBox())!;
    const navBox = (await nav(page).boundingBox())!;
    expect(textBox.y + textBox.height).toBeLessThanOrEqual(navBox.y);
  });

  // Squash and stretch: "Nuevo" se aplasta bajo el dedo
  // (antes solo el ripple, que con guantes o al sol casi no se nota).
  test("'Nuevo' se aplasta al oprimirlo y abre el formulario sin esperar", async ({ page }) => {
    await page.goto("/hallazgos");
    await hideDevOverlays(page);
    const fab = nav(page).getByRole("link", { name: "Nuevo hallazgo" });
    const { pressed } = await pressAndRelease(page, fab);
    // Más ancho y más bajo mientras se oprime.
    expect(pressed).toEqual({ x: 1.06, y: 0.92 });
    // Al soltar abre el formulario de inmediato (ahí la barra se oculta): el
    // rebote no retrasa la navegación.
    await expect(page).toHaveURL(/\/hallazgos\/form$/);
  });

  test("con 'reducir movimiento' 'Nuevo' no se deforma", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/hallazgos");
    await hideDevOverlays(page);
    const fab = nav(page).getByRole("link", { name: "Nuevo hallazgo" });
    // (Al soltar abre el formulario de inmediato: no queda forma que medir.)
    const { pressed } = await pressAndRelease(page, fab);
    expect(pressed).toEqual({ x: 1, y: 1 });
    await expect(page).toHaveURL(/\/hallazgos\/form$/);
  });
});

test("en escritorio no hay barra inferior", async ({ page }) => {
  await page.goto("/hallazgos");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(nav(page)).toHaveCount(0);
});

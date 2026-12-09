import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";

// Menú lateral (colapsado, expandido y móvil), tema claro/oscuro y menú
// según el rol del usuario.

test.describe("Navegación", () => {
  test("el menú colapsado abre cada grupo en un menú flotante", async ({ page }) => {
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Menú principal" });
    await nav.getByRole("button", { name: "General" }).click();
    await page.getByRole("menuitem", { name: "Usuarios" }).click();
    await expect(page).toHaveURL(/\/users$/);

    await nav.getByRole("button", { name: "General" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("el menú expandido despliega grupos y navega", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Abrir menú" }).click();
    const nav = page.getByRole("navigation", { name: "Menú principal" });

    // El grupo va antes que su opción del mismo nombre.
    const group = nav.getByRole("button", { name: "Criterios", exact: true }).first();
    await group.click();
    await nav.getByRole("button", { name: "Tipos de criterios" }).click();
    await expect(page).toHaveURL(/\/secondary-types$/);
    // El grupo con la página activa queda abierto; se puede cerrar.
    await group.click();
    await group.click();

    await nav.getByRole("button", { name: "Hallazgos" }).click();
    await expect(page).toHaveURL(/\/hallazgos$/);
    await page.getByRole("button", { name: "Cerrar menú" }).click();
    await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
  });

  test("en móvil el menú es un panel que se cierra al navegar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Abrir menú" }).click();
    const nav = page.getByRole("navigation", { name: "Menú principal" });
    await nav
      .getByRole("button", { name: "Configuración" })
      .or(nav.getByRole("button", { name: "General" }))
      .first()
      .click();
    await nav.getByRole("button", { name: "Plantas" }).click();
    await expect(page).toHaveURL(/\/manufacturing-plants$/);
    await expect(nav).toBeHidden();
  });

  test("el tema elegido se conserva al recargar", async ({ page }) => {
    const themeButton = (label: string) =>
      page.getByRole("button", { name: `Cambiar tema (actual: ${label})` });
    const chooseTheme = async (from: string, to: string) => {
      await themeButton(from).click();
      await page.getByRole("menuitemradio", { name: to }).click();
      await expect(themeButton(to)).toBeVisible();
    };

    await page.goto("/dashboard");
    await chooseTheme("Sistema", "Oscuro");
    await page.reload();
    await expect(themeButton("Oscuro")).toBeVisible();

    await chooseTheme("Oscuro", "Claro");
    await page.reload();
    await expect(themeButton("Claro")).toBeVisible();
  });

  for (const role of ["General", "Supervisor"]) {
    test(`un usuario ${role} no ve la configuración de administrador`, async ({ page }) => {
      await mockGet(page, "/users/get-information-current-user", {
        id: 7101,
        name: `E2E ${role}`,
        email: `e2e-${role.toLowerCase()}@example.com`,
        role,
        isActive: true,
        manufacturingPlants: [{ id: 1, name: "Planta" }],
        zones: [],
      });
      await page.goto("/hallazgos");
      await page.getByRole("button", { name: "Abrir menú" }).click();
      const nav = page.getByRole("navigation", { name: "Menú principal" });
      await expect(nav.getByRole("button", { name: "Hallazgos" })).toBeVisible();
      await expect(nav.getByRole("button", { name: "Usuarios" })).toHaveCount(0);
      await expect(nav.getByRole("button", { name: "Comportamiento seguro (ICS)" })).toHaveCount(0);
    });
  }
});

// Riel de íconos (menú colapsado en escritorio): crecen al acercarse el
// cursor, como una lupa que viaja con él.
test.describe("Menú: magnificación del riel", () => {
  /** Ancho en pantalla de cada ícono del riel, en orden. */
  const iconWidths = (page: Page) =>
    page
      .getByRole("navigation", { name: "Menú principal" })
      .locator(".MuiListItemIcon-root svg")
      .evaluateAll((icons) => icons.map((icon) => icon.getBoundingClientRect().width));

  /** Abre una pantalla y espera el riel con sus íconos dibujados. */
  const openRail = async (page: Page) => {
    await page.goto("/dashboard");
    await expect(
      page.getByRole("navigation", { name: "Menú principal" }).locator(".MuiListItemIcon-root svg"),
    ).not.toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Menú principal" })
        .locator(".MuiListItemIcon-root svg")
        .last(),
    ).toBeVisible();
  };

  /** Pone el cursor sobre el centro del ícono `index`. */
  const hoverIcon = async (page: Page, index: number) => {
    const box = await page
      .getByRole("navigation", { name: "Menú principal" })
      .locator(".MuiListItemIcon-root")
      .nth(index)
      .boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2, { steps: 4 });
  };

  test("el ícono bajo el cursor crece, sus vecinos un poco y los lejanos no", async ({ page }) => {
    await openRail(page);
    const normal = (await iconWidths(page))[0];
    expect(normal).toBeGreaterThan(0);

    await hoverIcon(page, 3);
    // 1.6× bajo el cursor (con la transición de 90 ms ya terminada).
    await expect.poll(async () => (await iconWidths(page))[3] / normal).toBeGreaterThan(1.5);
    const widths = await iconWidths(page);
    const neighbor = widths[2] / normal;
    expect(neighbor).toBeGreaterThan(1.05);
    expect(neighbor).toBeLessThan(widths[3] / normal);
    // Más allá del radio (110 px), tamaño normal.
    expect(widths.at(-1)! / normal).toBeCloseTo(1, 2);

    // La lupa viaja con el cursor.
    await hoverIcon(page, 6);
    await expect.poll(async () => (await iconWidths(page))[6] / normal).toBeGreaterThan(1.5);
    await expect.poll(async () => (await iconWidths(page))[3] / normal).toBeLessThan(1.2);

    // Al salir del riel, todos vuelven a su tamaño.
    await page.mouse.move(800, 450);
    await expect.poll(async () => Math.max(...(await iconWidths(page))) / normal).toBeCloseTo(1, 2);
  });

  test("con 'reducir movimiento' los íconos no cambian de tamaño", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openRail(page);
    const before = await iconWidths(page);
    await hoverIcon(page, 3);
    await page.waitForTimeout(300);
    expect(await iconWidths(page)).toEqual(before);
  });

  test("con el menú expandido (con texto) no hay magnificación", async ({ page }) => {
    await openRail(page);
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(
      page.getByRole("navigation", { name: "Menú principal" }).getByText("Dashboard"),
    ).toBeVisible();
    const before = await iconWidths(page);
    await hoverIcon(page, 0);
    await page.waitForTimeout(300);
    expect(await iconWidths(page)).toEqual(before);
  });
});

test.describe("Entrada de cada pantalla", () => {
  // Al navegar por el menú, el título sube letra por letra y las tarjetas
  // entran escalonadas; con "reducir movimiento", aparecen sin animación.
  const enterAnimations = (page: Page) =>
    page.evaluate(() =>
      document.getAnimations().map((animation) => ({
        id: animation.id,
        name: (animation as CSSAnimation).animationName ?? "",
        delay: Number(animation.effect?.getTiming().delay ?? 0),
      })),
    );

  test("el título y las tarjetas entran al cambiar de pantalla", async ({ page }) => {
    // La lista se retiene mientras se mide: entran juntos los filtros y el
    // esqueleto de la lista, escalonados. Antes dependía de la API: si la
    // lista llegaba pronto, el esqueleto ya no estaba (getAnimations solo ve
    // elementos en la página) y la tabla, montada tarde, entra sin espera
    // (su turno ya pasó), así que todas las animaciones vistas tenían 0 ms.
    let releaseList = () => {};
    const listHeld = new Promise<void>((resolve) => (releaseList = resolve));
    await page.route("**/api/v1/evidences?*", async (route) => {
      await listHeld;
      await route.fallback();
    });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Menú principal" })
      .getByRole("button", { name: "Hallazgos", exact: true })
      .click();
    // El lector de pantalla oye el título completo, no letra por letra.
    await expect(
      page.getByRole("heading", { level: 1, name: "Hallazgos", exact: true }),
    ).toBeVisible();

    await expect
      .poll(
        async () => (await enterAnimations(page)).filter(({ id }) => id === "page-enter").length,
      )
      .toBeGreaterThan(1);
    const animations = await enterAnimations(page);
    const cards = animations.filter(({ id }) => id === "page-enter");
    // Escalonadas: cada tarjeta empieza después que la anterior.
    expect(cards.map(({ delay }) => delay)).toEqual(
      [...cards.map(({ delay }) => delay)].sort((a, b) => a - b),
    );
    expect(new Set(cards.map(({ delay }) => delay)).size).toBeGreaterThan(1);
    expect(animations.filter(({ name }) => name === "pageTitleCharRise")).toHaveLength(
      "Hallazgos".length,
    );

    releaseList();
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("con 'reducir movimiento' las tarjetas aparecen sin animación", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Menú principal" })
      .getByRole("button", { name: "Hallazgos", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Hallazgos", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Filtros" })).toBeVisible();
    await page.waitForTimeout(300);
    expect((await enterAnimations(page)).filter(({ id }) => id === "page-enter")).toEqual([]);
  });
});

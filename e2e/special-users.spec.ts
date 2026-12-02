import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import { openFilters, sessionPlants } from "./support/ui";

// Usuarios con reglas especiales (solo HDS, EPP, dashboard restringido) y
// fallas al consultar permisos. El API calcula los indicadores; la sesión se
// simula.

const asUser = async (
  page: Page,
  email: string,
  role = "General",
  eppAccess = false,
  flags: { hdsOnly?: boolean; restrictedDashboard?: boolean } = {},
) => {
  await mockGet(page, "/users/get-information-current-user", {
    id: 7201,
    name: "E2E Especial",
    email,
    role,
    isActive: true,
    manufacturingPlants: [{ id: 1, name: "Planta" }],
    zones: [],
    eppAccess,
    ...flags,
  });
};

const nav = (page: Page) => page.getByRole("navigation", { name: "Menú principal" });

test.describe("Usuarios especiales", () => {
  test("el usuario de HDS solo ve HDS y el dashboard lo redirige", async ({ page }) => {
    await asUser(page, "e2e-hds@example.com", "General", false, { hdsOnly: true });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/hds$/);
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(
      nav(page).getByRole("button", { name: "Hojas de datos de seguridad" }),
    ).toBeVisible();
    await expect(nav(page).getByRole("button", { name: "Hallazgos" })).toHaveCount(0);
  });

  test("el usuario de EPP ve EPP y extintores, no HDS", async ({ page }) => {
    // El API calcula eppAccess (correo autorizado para EPP).
    await asUser(page, "epp@example.com", "General", true);
    await page.goto("/epp");
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(nav(page).getByRole("button", { name: "Inspección de extintores" })).toBeVisible();
    await expect(
      nav(page).getByRole("button", { name: "Hojas de datos de seguridad" }),
    ).toHaveCount(0);
  });

  test("el dashboard restringido oculta clasificaciones de comportamiento", async ({ page }) => {
    await asUser(page, "e2e-dashboard@example.com", "Administrador", false, {
      restrictedDashboard: true,
    });
    await page.goto("/dashboard");
    await openFilters(page);
    await page.getByRole("combobox", { name: "Clasificación" }).click();
    const options = page.getByRole("listbox").getByRole("option");
    await expect(options.first()).toBeVisible();
    await expect(
      options.filter({ hasText: /^Comportamiento inseguro$|^Condición insegura$/ }),
    ).toHaveCount(0);
  });

  test("si falla la consulta de acceso a Gemba Walk se oculta el módulo", async ({ page }) => {
    await asUser(page, "e2e-general@example.com");
    await mockGet(page, "/gemba-walk/walks/access", { message: "Error" }, { status: 500 });
    await page.goto("/hallazgos");
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(nav(page).getByRole("button", { name: "Gemba Walk - Recorridos" })).toHaveCount(0);
  });

  test("hallazgos funciona con una sesión sin permisos especiales (API anterior)", async ({
    page,
  }) => {
    // Sin evidencePermissions en la sesión: sin acciones especiales, sin error.
    await asUser(page, "e2e-sin-permisos@example.com");
    await page.goto("/hallazgos");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await sessionPlants(page);
    const permissions = await page.evaluate(
      () => JSON.parse(sessionStorage.getItem("user-session") || "{}").state?.evidencePermissions,
    );
    expect(permissions).toEqual({ supervisorOverride: false, cancelEvidence: false });
  });
});

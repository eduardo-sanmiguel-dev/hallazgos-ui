import type { Page } from "@playwright/test";

import { captureWrites } from "./support/api";
import { expect, test } from "./support/fixtures";
import { toast } from "./support/ui";

// Recuperación y restablecimiento de contraseña, sin sesión. Las peticiones
// al API se interceptan: no se envían correos ni se cambian contraseñas.

test.use({ storageState: { cookies: [], origins: [] } });

const respondMessage = { respond: () => ({ message: "E2E listo" }) };

/** Envía el formulario con `email` y espera el aviso de validación. */
const submitExpecting = async (page: Page, button: string, message: string) => {
  await page.getByRole("button", { name: button }).click();
  await expect(toast(page, message).first()).toBeVisible();
};

test.describe("Contraseña", () => {
  test("muestra y oculta la contraseña del login", async ({ page }) => {
    await page.goto("/");
    const password = page.getByLabel("Contraseña", { exact: true });
    await password.fill("secreto");
    await page.getByRole("button", { name: "display the password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "hide the password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("pide el correo de recuperación (sin enviarlo)", async ({ page }) => {
    const writes = await captureWrites(page, respondMessage);
    await page.goto("/");
    await page.getByText("¿Has olvidado tu contraseña?").click();

    const email = page.getByLabel("Correo Electrónico");
    const send = "Enviar correo de recuperación";
    await email.fill("");
    await submitExpecting(page, send, "El correo electrónico es requerido");
    await email.fill("no-es-correo");
    await submitExpecting(page, send, "El correo electrónico no es válido");
    expect(writes).toEqual([]);

    // Con espacios alrededor: se envía sin ellos (el API valida que sea un correo).
    await email.fill("  e2e@example.com ");
    await submitExpecting(page, send, "E2E listo");
    expect(writes).toEqual([
      {
        method: "POST",
        path: "/auth/forgot-password",
        body: { email: "e2e@example.com" },
      },
    ]);
    // Regresa al login.
    await expect(page.getByRole("button", { name: "Iniciar" })).toBeVisible();
  });

  test("restablece la contraseña con el token del correo (sin guardar)", async ({ page }) => {
    const writes = await captureWrites(page, respondMessage);
    // El loader valida el enlace antes de mostrar el formulario. Simula un
    // token válido sin enviar correos ni cambiar contraseñas en desarrollo.
    await page.route("**/auth/check-token-restore-password", (route) =>
      route.fulfill({ json: {} }),
    );
    await page.goto("/?token=token-e2e");
    await expect(page.getByLabel("Nueva contraseña")).toBeVisible();

    const email = page.getByLabel("Correo Electrónico");
    const password = page.getByLabel("Nueva contraseña");
    const confirm = page.getByLabel("Repetir contraseña");
    const send = "Restablecer contraseña y entrar";

    await email.fill("");
    await submitExpecting(page, send, "El correo electrónico es requerido");
    await email.fill("e2e@example.com");
    await password.fill("");
    await submitExpecting(page, send, "La contraseña es requerida");
    await password.fill("nueva-e2e-123");
    await confirm.fill("otra");
    await submitExpecting(page, send, "Las contraseñas no coinciden");
    await confirm.fill("nueva-e2e-123");
    await email.fill("no-es-correo");
    await submitExpecting(page, send, "El correo electrónico no es válido");
    expect(writes).toEqual([]);

    await email.fill("e2e@example.com");
    const historyBefore = await page.evaluate(() => history.length);
    await submitExpecting(page, send, "E2E listo");
    // Sale del enlace con replace: "Atrás" no regresa a la URL con el token.
    await expect(page).not.toHaveURL(/token=/);
    expect(await page.evaluate(() => history.length)).toBe(historyBefore);
    expect(writes).toEqual([
      {
        method: "POST",
        path: "/auth/login-restore-password",
        body: expect.objectContaining({
          email: "e2e@example.com",
          password: "nueva-e2e-123",
          token: "token-e2e",
        }),
      },
    ]);
  });
});

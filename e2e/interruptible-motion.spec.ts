import type { CDPSession, Page } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { pickOption, waitForPageEnter } from "./support/ui";

// Interruptible motion: una animación en curso no ignora lo que la persona
// hace ni salta si cambia de idea. Las animaciones se ralentizan (CDP) para
// actuar a medio camino de forma determinista.

const slowAnimations = async (page: Page, rate = 0.1) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
  return cdp;
};
const normalSpeed = (cdp: CDPSession) => cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });

interface Recorded {
  first: string;
  duration: number;
}

/** Anota primer fotograma y duración de las animaciones con ese `id`. */
const trackAnimations = (page: Page, id: string, property: "clipPath" | "transform") =>
  page.addInitScript(
    ({ id, property }) => {
      const w = window as unknown as { __recorded: Recorded[] };
      w.__recorded = [];
      const { animate } = Element.prototype as {
        animate: Element["animate"] & ThisType<Element>;
      };
      Element.prototype.animate = function (this: Element, keyframes, options) {
        if (typeof options === "object" && options.id === id && Array.isArray(keyframes)) {
          w.__recorded.push({
            first: String(keyframes[0]?.[property]),
            duration: Number(options.duration),
          });
        }
        return animate.call(this, keyframes, options);
      };
    },
    { id, property },
  );

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { __recorded: Recorded[] }).__recorded);

test("un clic durante el fundido de pestañas no se pierde", async ({ page }) => {
  await page.goto("/dashboard");
  const tab = (name: string) => page.getByRole("tab", { name: new RegExp(`^${name}`) });
  await expect(tab("Mapa de calor")).toBeVisible();
  await waitForPageEnter(page);
  const target = (await tab("Histórico").boundingBox())!;
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;

  const cdp = await slowAnimations(page);
  await tab("Mapa de calor").click();
  // A medio fundido (dura 2.5 s ralentizado). Chrome no deja tocar lo que
  // fotografió: el clic le llegaba a <html> y se perdía.
  await expect
    .poll(() =>
      page.evaluate(() =>
        document
          .getAnimations()
          .some((animation) =>
            String((animation.effect as KeyframeEffect | null)?.pseudoElement).includes(
              "view-transition",
            ),
          ),
      ),
    )
    .toBe(true);
  await page.mouse.click(x, y);
  await normalSpeed(cdp);

  await expect(tab("Histórico")).toHaveAttribute("aria-selected", "true");
});

test("si el guardado termina mientras el botón se encoge, regresa desde donde va", async ({
  page,
}) => {
  await trackAnimations(page, "button-morph", "clipPath");
  // Responde al instante (con error de campo: no escribe nada).
  await page.route("**/api/v1/processes", (route) =>
    route.request().method() !== "POST"
      ? route.fallback()
      : route.fulfill({
          status: 400,
          json: {
            statusCode: 400,
            code: "VALIDATION_FAILED",
            message: "Revisa 1 campo: Nombre.",
            error: "Bad Request",
            errors: { name: "Debe tener máximo 5 caracteres." },
          },
        }),
  );
  await page.goto("/processes/form");
  await page.getByLabel("Nombre").fill("E2E nombre largo");
  await pickOption(page, "Planta");

  const cdp = await slowAnimations(page);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Debe tener máximo 5 caracteres.")).toBeVisible();
  await normalSpeed(cdp);

  await expect.poll(async () => (await recorded(page)).length).toBe(2);
  const [shrink, back] = await recorded(page);
  expect(shrink.duration).toBe(220);
  // Parte del recorte a medio camino (no del círculo completo) y tarda lo
  // que ya había recorrido.
  expect(back.first).not.toBe("undefined");
  expect(back.first).not.toContain("calc(50%");
  expect(back.duration).toBeLessThan(220);
  await expect
    .poll(() =>
      page
        .getByRole("button", { name: "Guardar" })
        .evaluate((button) => getComputedStyle(button).clipPath),
    )
    .toBe("none");
});

test.describe("en celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("un diálogo cerrado mientras aún crece se encoge desde su escala actual", async ({
    page,
  }) => {
    await trackAnimations(page, "dialog-origin", "transform");
    await page.goto("/users");
    const remove = page.getByRole("button", { name: "Eliminar" }).first();
    await expect(remove).toBeVisible();
    await waitForPageEnter(page);
    const box = (await remove.boundingBox())!;

    const cdp = await slowAnimations(page);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("dialog")).toBeVisible();
    // A medio crecer (ralentizado): se cierra con Escape.
    await page.keyboard.press("Escape");
    await normalSpeed(cdp);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const [grow, shrink] = await recorded(page);
    expect(grow).toEqual({ first: "scale(0.9)", duration: 225 });
    // Antes partía de "none" (tamaño completo): saltaba antes de encogerse.
    expect(shrink.first).toMatch(/^matrix\(0\.9\d*, /);
    expect(shrink.duration).toBeLessThan(195);
  });
});

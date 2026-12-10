import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import { waitForPageEnter } from "./support/ui";

// Listados: al cambiar de página, las filas (tarjetas en celular) nuevas
// entran escalonadas de arriba abajo. La primera carga no (entra con la
// pantalla) y con "reducir movimiento" aparecen directo. Zonas simuladas:
// 12, en dos páginas.

const PLANT = { id: 1, name: "Planta E2E" };
const USER = { id: 1, name: "E2E", email: "e2e@example.com" };

const zone = (id: number) => ({
  id,
  name: `E2E Zona ${String(id).padStart(2, "0")}`,
  isActive: true,
  createdBy: USER,
  updatedBy: null,
  createdAt: "2026-12-01T12:00:00.000Z",
  updatedAt: "2026-12-01T12:00:00.000Z",
  manufacturingPlant: PLANT,
  area: null,
});

const mockZones = async (page: Page) => {
  const zones = Array.from({ length: 12 }, (_, index) => zone(index + 1));
  for (const pageNumber of [1, 2]) {
    await mockGet(
      page,
      "/zones",
      { data: zones.slice((pageNumber - 1) * 10, pageNumber * 10), count: zones.length },
      {
        when: (url) =>
          url.searchParams.get("page") === String(pageNumber) &&
          url.searchParams.get("view") !== "options",
      },
    );
  }
};

/** Entradas escalonadas de listados: etiqueta del elemento y retraso. */
const trackStaggers = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __staggers: { tag: string; delay: number }[] };
    w.__staggers = [];
    const { animate } = Element.prototype as { animate: Element["animate"] & ThisType<Element> };
    Element.prototype.animate = function (this: Element, keyframes, options) {
      if (typeof options === "object" && options.id === "list-stagger") {
        w.__staggers.push({ tag: this.tagName, delay: Number(options.delay ?? 0) });
      }
      return animate.call(this, keyframes, options);
    };
  });
const staggers = (page: Page) =>
  page.evaluate(() => (window as unknown as { __staggers: unknown[] }).__staggers);

const openZones = async (page: Page) => {
  await trackStaggers(page);
  await mockZones(page);
  await page.goto("/zones");
  await expect(page.getByText("E2E Zona 01").first()).toBeVisible();
  await waitForPageEnter(page);
};

const goToPage = (page: Page, name: "Página siguiente" | "Página anterior") =>
  page.getByRole("button", { name }).first().click();

test.describe("Listados escalonados", () => {
  test("al cambiar de página las filas nuevas entran de arriba abajo", async ({ page }) => {
    await openZones(page);
    // Primera carga: entra con la pantalla, sin escalonar las filas.
    expect(await staggers(page)).toEqual([]);

    await goToPage(page, "Página siguiente");
    await expect(page.getByText("E2E Zona 12").first()).toBeVisible();
    await expect
      .poll(() => staggers(page))
      .toEqual([
        { tag: "TR", delay: 0 },
        { tag: "TR", delay: 35 },
      ]);

    // De vuelta: diez filas nuevas, cada una después de la anterior; las que
    // quedan fuera de la ventana no esperan turno.
    await goToPage(page, "Página anterior");
    await expect(page.getByText("E2E Zona 01").first()).toBeVisible();
    await expect.poll(async () => (await staggers(page)).length).toBeGreaterThan(4);
    const back = ((await staggers(page)) as { tag: string; delay: number }[]).slice(2);
    expect(back.length).toBeLessThanOrEqual(10);
    expect(back.map(({ delay }) => delay)).toEqual(back.map((_, index) => index * 35));
  });

  test("con 'reducir movimiento' las filas aparecen directo", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openZones(page);
    await goToPage(page, "Página siguiente");
    await expect(page.getByText("E2E Zona 12").first()).toBeVisible();
    expect(await staggers(page)).toEqual([]);
  });

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("las tarjetas nuevas entran escalonadas", async ({ page }) => {
      await openZones(page);
      expect(await staggers(page)).toEqual([]);

      await goToPage(page, "Página siguiente");
      await expect(page.getByText("E2E Zona 12").first()).toBeVisible();
      await expect
        .poll(() => staggers(page))
        .toEqual([
          { tag: "LI", delay: 0 },
          { tag: "LI", delay: 35 },
        ]);
    });
  });
});

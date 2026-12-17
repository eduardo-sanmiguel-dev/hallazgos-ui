import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import {
  fillDate,
  openFilters,
  pickMany,
  pickOption,
  sessionPlants,
  trackPageErrors,
} from "./support/ui";

// Filtros de la lista de hallazgos con los catálogos reales. Cada filtro
// viaja como parámetro de GET /evidences (listas separadas por comas).

/** Espera la siguiente consulta de hallazgos cuyos parámetros cumplan `match`. */
const nextQuery = (page: Page, match: (params: Record<string, string>) => boolean) =>
  page.waitForRequest((request) => {
    const url = new URL(request.url());
    if (!url.pathname.endsWith("/api/v1/evidences")) return false;
    return match(Object.fromEntries(url.searchParams));
  });

const chip = (page: Page, text: string | RegExp) =>
  page.locator(".MuiChip-root").filter({ hasText: text });

test.describe("Hallazgos: filtros", () => {
  // Antes "Tipo" quedaba deshabilitado sin clasificación: en celular se tocaba
  // varias veces sin respuesta (rage click en RUM).
  test("Tipo sin clasificación abre y dice qué elegir antes", async ({ page }) => {
    await page.goto("/hallazgos");
    await openFilters(page);
    const type = page.getByRole("combobox", { name: "Tipo", exact: true });
    await expect(type).toBeEnabled();
    await type.click();
    await expect(page.locator(".MuiAutocomplete-noOptions")).toHaveText(
      "Seleccione una clasificación",
    );
    await expect(page.getByRole("option")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await pickMany(page, "Clasificación");
    await type.click();
    await expect(page.getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Escape");
  });

  // En RUM se vio a alguien recorrer y arrastrar la lista de "Tipo" sin saber
  // que podía escribir para filtrar.
  test("las listas largas invitan a escribir para buscar", async ({ page }) => {
    await mockGet(page, "/main-types", [
      {
        id: 9801,
        name: "E2E Muchos tipos",
        isActive: true,
        secondaryTypes: Array.from({ length: 8 }, (_, index) => ({
          id: 9810 + index,
          name: `E2E Tipo ${index + 1}`,
          isActive: true,
        })),
      },
      { id: 9802, name: "E2E Pocos tipos", isActive: true, secondaryTypes: [] },
    ]);
    await page.goto("/hallazgos");
    await openFilters(page);

    // Dos clasificaciones: caben sin desplazar, sin aviso.
    const mainType = page.getByRole("combobox", { name: "Clasificación", exact: true });
    await expect(mainType).not.toHaveAttribute("placeholder");
    await pickMany(page, "Clasificación");

    const type = page.getByRole("combobox", { name: "Tipo", exact: true });
    await expect(type).toHaveAttribute("placeholder", "Escribe para buscar");
    await type.click();
    await expect(page.getByRole("option", { name: /^E2E Tipo \d$/ })).toHaveCount(8);
    await page.getByRole("option", { name: "E2E Tipo 1" }).click();
    await page.keyboard.press("Escape");
    // Con algo elegido ya no se muestra.
    await expect(type).not.toHaveAttribute("placeholder");
  });

  // En RUM se vio a alguien tocar "Mes anterior" 9 veces seguidas antes de
  // encontrar los años para llegar a 2022.
  test("el calendario de fechas abre en los meses y el año está a un toque", async ({ page }) => {
    await page.goto("/hallazgos");
    await openFilters(page);
    await page
      .getByRole("group", { name: "Fecha inicio" })
      .locator("..")
      .getByRole("button", { name: /^Elige fecha/ })
      .click();
    const calendar = page.getByRole("dialog");

    // Abre en los 12 meses, sin flechas de mes.
    await expect(calendar.getByRole("radio", { name: /^ene/i })).toBeVisible();
    await expect(calendar.getByRole("button", { name: "Mes anterior" })).toHaveCount(0);

    const byDate = nextQuery(page, (v) => v.startDate === "15/03/2022");
    await calendar.locator(".MuiPickersCalendarHeader-labelContainer").click();
    await calendar.getByRole("radio", { name: "2022" }).click();
    await calendar.getByRole("radio", { name: /^mar/i }).click();
    await calendar.getByRole("gridcell", { name: "15" }).click();
    await expect(calendar).toHaveCount(0);
    await byDate;
  });

  test("aplica cada filtro y los limpia", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackPageErrors(page);
    await page.goto("/hallazgos");
    await openFilters(page);
    await expect(chip(page, "Sin filtros seleccionados")).toBeVisible();

    // IDs: se normalizan las comas y se aplican tras una pausa.
    const byIds = nextQuery(page, (v) => v.ids === "1,2");
    await page.getByLabel("ID(s)").fill("1,,2,");
    await byIds;
    await expect(chip(page, "IDs: 1,2")).toBeVisible();
    const byId = nextQuery(page, (v) => v.id === "1");
    await page.getByLabel("ID(s)").fill("1");
    await byId;
    await page.getByLabel("ID(s)").fill("");

    const [plant] = await sessionPlants(page);
    const byPlant = nextQuery(page, (v) => v.manufacturingPlantId === String(plant.id));
    await pickOption(page, "Planta", plant.name);
    await byPlant;
    await expect(chip(page, `Planta: ${plant.name}`)).toBeVisible();

    const byMainTypes = nextQuery(page, (v) => !!v.mainTypeIds);
    await pickMany(page, "Clasificación", 3);
    await byMainTypes;
    await expect(chip(page, /^Clasificación: .+ \+1$/)).toBeVisible();

    const bySecondary = nextQuery(page, (v) => !!v.secondaryTypeIds);
    await pickMany(page, "Tipo");
    await bySecondary;

    const byAreas = nextQuery(page, (v) => !!v.areaIds);
    await pickMany(page, "Zonas");
    await byAreas;

    const byZones = nextQuery(page, (v) => !!v.zoneIds);
    await pickMany(page, "Lugar");
    await byZones;

    const byStatuses = nextQuery(page, (v) => !!v.statuses);
    await pickMany(page, "Estatus", 2);
    await byStatuses;

    const year = new Date().getFullYear();
    const byDate = nextQuery(page, (v) => !!v.startDate);
    await fillDate(page, "Fecha inicio", `01/01/${year}`);
    await byDate;
    await fillDate(page, "Fecha fin", `31/12/${year}`);

    await page.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(chip(page, "Sin filtros seleccionados")).toBeVisible();
    await expect(page.getByRole("button", { name: "Limpiar filtros" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("filtra por responsables", async ({ page }) => {
    await page.goto("/hallazgos");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    const byResponsibles = nextQuery(page, (v) => !!v.responsibleIds);
    await pickMany(page, "Responsables", 3);
    await byResponsibles;
    await expect(chip(page, /^Responsables: /)).toBeVisible();
  });

  // Los responsables de los lugares elegidos los filtra la API (zoneIds):
  // el UI ya no recibe las zonas de cada usuario.
  test("los responsables se piden por planta y lugar a la API", async ({ page }) => {
    const errors = trackPageErrors(page);
    const user = (id: number, name: string) => ({
      id,
      name,
      email: `e2e-${id}@example.com`,
      role: "Supervisor",
    });
    const requests: URL[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith("/api/v1/users")) requests.push(url);
    });
    await mockGet(page, "/users", [user(9902, "E2E De la planta"), user(9901, "E2E Del lugar")], {
      when: (url) => !url.searchParams.has("zoneIds"),
    });
    await mockGet(page, "/users", [user(9901, "E2E Del lugar")], {
      when: (url) => url.searchParams.has("zoneIds"),
    });

    await page.goto("/hallazgos");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    // Elige al que no está en el lugar: al filtrar por lugar debe quitarse.
    expect(await pickMany(page, "Responsables")).toEqual(["E2E De la planta"]);
    await expect(chip(page, "Responsables: E2E De la planta")).toBeVisible();

    await pickMany(page, "Lugar");
    await expect(chip(page, /^Responsables: /)).toHaveCount(0);
    await page.getByRole("combobox", { name: "Responsables", exact: true }).click();
    const options = page
      .getByRole("listbox")
      .getByRole("option")
      .filter({ hasNotText: /^(Todos|Ninguno)$/ });
    await expect(options).toHaveText(["E2E Del lugar"]);

    const last = requests.at(-1)!;
    expect(last.searchParams.get("view")).toBe("options");
    expect(last.searchParams.get("manufacturingPlantId")).toBe(String(plant.id));
    expect(last.searchParams.get("zoneIds")).toMatch(/^\d+(,\d+)*$/);
    expect(errors).toEqual([]);
  });

  test("llega con los filtros del dashboard en la URL", async ({ page }) => {
    await page.goto("/hallazgos");
    const [plant] = await sessionPlants(page);
    const query = nextQuery(
      page,
      (v) =>
        v.manufacturingPlantId === String(plant.id) &&
        !!v.mainTypeIds &&
        !!v.areaIds &&
        v.startDate === "01/01/2026",
    );
    await page.goto(
      `/hallazgos?manufacturingPlantId=${plant.id}&startDate=01/01/2026&endDate=31/12/2026&mainTypeIds=1,2&areaIds=1&responsibleIds=1`,
    );
    await query;
    // Con la barra cerrada, el resumen muestra los filtros recibidos.
    const summary = page.getByRole("group", { name: "Filtros aplicados" });
    await expect(
      summary.locator(".MuiChip-root").filter({ hasText: `Planta: ${plant.name}` }),
    ).toBeVisible();
  });
  // "Sin zona" del dashboard: lugares sin zona. Excluye las zonas: con
  // ambas la API no devuelve nada.
  test("'Sin zona' llega por la URL y elegir una zona lo reemplaza", async ({ page }) => {
    await page.goto("/hallazgos");
    const [plant] = await sessionPlants(page);
    // La opción solo aparece si algún lugar de la planta no tiene zona.
    const manufacturingPlant = { id: plant.id, name: plant.name };
    await mockGet(page, "/zones", [
      {
        id: 9901,
        name: "E2E Pasillo",
        manufacturingPlant,
        area: { id: 9902, name: "E2E Almacén" },
      },
      { id: 9903, name: "E2E Patio", manufacturingPlant, area: null },
    ]);
    const withoutArea = nextQuery(
      page,
      (v) => v.manufacturingPlantId === String(plant.id) && v.withoutArea === "true",
    );
    await page.goto(
      `/hallazgos?manufacturingPlantId=${plant.id}&withoutArea=true&areaIds=1&states=Abierto`,
    );
    const first = await withoutArea;
    expect(new URL(first.url()).searchParams.has("areaIds")).toBe(false);
    await openFilters(page);
    await expect(chip(page, "Zonas: Sin zona")).toBeVisible();

    // Elegir una zona quita "Sin zona" (la opción sigue en la lista).
    const zones = page.getByRole("combobox", { name: "Zonas", exact: true });
    await zones.click();
    await expect(page.getByRole("option", { name: "Sin zona" })).toBeVisible();
    const byArea = nextQuery(page, (v) => v.areaIds === "9902" && !v.withoutArea);
    await page.getByRole("option", { name: "E2E Almacén" }).click();
    await page.keyboard.press("Escape");
    await byArea;
    await expect(chip(page, "Zonas: Sin zona")).toHaveCount(0);

    // Y volver a elegir "Sin zona" quita las zonas.
    await zones.click();
    const again = nextQuery(page, (v) => v.withoutArea === "true" && !v.areaIds);
    await page.getByRole("option", { name: "Sin zona" }).click();
    await page.keyboard.press("Escape");
    await again;
    await expect(chip(page, "Zonas: Sin zona")).toBeVisible();
  });
});

test.describe("Hallazgos: quitar filtros", () => {
  test("cada chip quita su filtro y las fechas se limpian desde su campo", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackPageErrors(page);
    await page.goto("/hallazgos");
    const [plant] = await sessionPlants(page);
    // Planta, responsables, estatus y periodo por la URL (como llegan desde el
    // dashboard); el resto, desde la barra.
    await page.goto(
      `/hallazgos?manufacturingPlantId=${plant.id}&responsibleIds=1&states=Abierto&startDate=01/01/2026&endDate=31/12/2026`,
    );
    await openFilters(page);
    await page.getByLabel("ID(s)").fill("1");
    await pickMany(page, "Clasificación");
    await pickMany(page, "Tipo");
    await pickMany(page, "Zonas");
    await pickMany(page, "Lugar");

    const toggle = page
      .getByRole("region", { name: "Filtros" })
      .getByRole("button", { name: /^Filtros/ });
    await toggle.click();
    const applied = page.getByRole("group", { name: "Filtros aplicados" });
    const removeIcons = applied.locator(".MuiChip-deleteIcon");
    await expect(removeIcons.first()).toBeVisible();
    const total = await removeIcons.count();
    expect(total).toBeGreaterThanOrEqual(8);
    for (let i = total - 1; i >= 0; i--) {
      if (i >= (await removeIcons.count())) continue;
      await removeIcons.nth(i).click();
      await page.waitForTimeout(300);
    }
    // Quitar la planta limpia también lo que depende de ella y recorre los
    // chips: se quitan los que queden.
    for (let i = 0; i < total && (await removeIcons.count()); i++) {
      await removeIcons.first().click();
      await page.waitForTimeout(300);
    }
    await expect(page.getByRole("region", { name: "Filtros" })).toContainText(
      /Sin filtros (aplicados|seleccionados)/,
    );

    // Fechas: el botón "Limpiar valor" de cada campo.
    const year = new Date().getFullYear();
    await fillDate(page, "Fecha inicio", `01/01/${year}`);
    await fillDate(page, "Fecha fin", `31/12/${year}`);
    for (const label of ["Fecha inicio", "Fecha fin"]) {
      const field = page.getByRole("group", { name: label });
      await field.click();
      await field.locator("..").getByRole("button", { name: "Limpiar valor" }).click();
    }
    await expect(page.getByRole("region", { name: "Filtros" })).toContainText(
      /Sin filtros (aplicados|seleccionados)/,
    );
    expect(errors).toEqual([]);
  });
});

// Doherty: tras cambiar un filtro, la consulta espera 400 ms (una sola por
// varias opciones seguidas) y la lista no cambiaba hasta que llegaba el
// esqueleto. Ahora se atenúa con una barra desde el primer momento.
test.describe("Hallazgos: respuesta inmediata al filtrar", () => {
  test("la lista avisa que se va a actualizar antes de que salga la consulta", async ({ page }) => {
    const errors = trackPageErrors(page);
    // Cuándo se ve el aviso (en la página) y cuándo sale cada consulta de la
    // lista (desde la prueba); mismo reloj.
    await page.addInitScript(() => {
      const seen: number[] = [];
      (window as unknown as { __updating: number[] }).__updating = seen;
      new MutationObserver(() => {
        // Atenuada y con la barra a la vez.
        if (
          document.querySelector(
            '[data-list-updating] [role="progressbar"][aria-label="Actualizando la lista"]',
          )
        )
          seen.push(Date.now());
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    const requests: number[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith("/api/v1/evidences")) requests.push(Date.now());
    });
    const updatingTimes = () =>
      page.evaluate(() => (window as unknown as { __updating: number[] }).__updating);

    await page.goto("/hallazgos");
    await openFilters(page);
    await expect(page.locator("[data-list-updating]")).toHaveCount(0);
    const before = requests.length;

    const byId = nextQuery(page, (v) => v.id === "1");
    await page.getByLabel("ID(s)").fill("1");
    // (No se espera a verla aquí: con la máquina cargada, los 400 ms pueden
    // pasar antes de mirar. Lo anota la página.)
    await byId;
    const updating = await updatingTimes();
    expect(requests.length).toBe(before + 1);
    expect(updating.length).toBeGreaterThan(0);
    // El aviso llegó antes que la consulta (la pausa de 400 ms).
    expect(requests.at(-1)! - updating[0]).toBeGreaterThan(250);

    // Ya consultando, el esqueleto toma su lugar y el aviso se va.
    await expect(page.locator("[data-list-updating]")).toHaveCount(0);
    await expect(page.getByRole("progressbar", { name: "Actualizando la lista" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

// RUM: la lista de responsables del filtro se volvía a pedir igual al
// regresar a la pestaña pasado 1 min (staleTime global). Es un catálogo: 5 min.
test("los responsables del filtro no se vuelven a pedir al regresar a la pestaña", async ({
  page,
}) => {
  await page.clock.install();
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/api/v1/users") && url.searchParams.get("view") === "options") {
      requests.push(request.url());
    }
  });
  await page.goto("/hallazgos");
  await openFilters(page);
  // Los responsables dependen de la planta elegida.
  if (!requests.length) await pickOption(page, "Planta");
  await expect.poll(() => requests.length).toBe(1);

  await page.clock.fastForward("02:00");
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  // Antes del arreglo la segunda petición salía al instante; se da margen.
  await page.waitForTimeout(1_000);
  expect(requests).toHaveLength(1);
});

import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import { CHART_CURSOR_SELECTOR, RUM_CONTROL_SELECTOR } from "../app/_shared/utils/rumControls";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import {
  countViewTransitions,
  pickMany,
  pickOption,
  sessionPlants,
  trackPageErrors,
  viewTransitions,
} from "./support/ui";

// Dashboard con los datos de la base de desarrollo: filtros, vistas
// (gráficas, mapa de calor, histórico) y exportaciones. Solo lectura.

/** Elige la primera planta y espera las gráficas de esa planta. */
const choosePlantAndWait = async (page: Page) => {
  await page.goto("/dashboard");
  const [plant] = await sessionPlants(page);
  await pickOption(page, "Planta", plant.name);
  await page.waitForLoadState("networkidle");
  return plant;
};

/**
 * Clic sobre la figura misma: el centro de una rebanada de dona puede caer en
 * el hueco, así que se busca un punto donde la figura sea lo de encima.
 */
const clickOnShape = async (page: Page, shape: ReturnType<Page["locator"]>) => {
  const point = await shape.evaluate((element) => {
    element.scrollIntoView({ block: "center" });
    const box = element.getBoundingClientRect();
    for (let y = 0.02; y < 1; y += 0.02) {
      for (let x = 0.02; x < 1; x += 0.02) {
        const px = box.left + box.width * x;
        const py = box.top + box.height * y;
        if (document.elementFromPoint(px, py) === element) return { x: px, y: py };
      }
    }
    return null;
  });
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x, point!.y);
  await page.mouse.click(point!.x, point!.y);
};

test.describe("Dashboard", () => {
  test("filtra por fechas, zonas, responsables y clasificación", async ({ page }) => {
    // Un año de datos en 10 gráficas: con la suite completa tarda más.
    test.setTimeout(120_000);
    const errors = trackPageErrors(page);
    await choosePlantAndWait(page);

    // Desde el inicio del año, para que haya datos: el atajo "Este año" del
    // control de periodo (antes, dos fechas sueltas).
    const year = new Date().getFullYear();
    const filterRequest = page.waitForRequest(
      (request) =>
        request.url().includes("/dashboard/") &&
        request.url().includes(`startDate=01%2F01%2F${year}`),
    );
    await pickOption(page, "Periodo", "Este año");
    await filterRequest;
    // Un solo filtro "Periodo" (antes, "Desde" y "Hasta").
    await expect(page.getByRole("region", { name: "Filtros" }).getByText("Este año")).toBeVisible();
    await page.waitForLoadState("networkidle");

    // Varias zonas ocultan las gráficas de proyección.
    const areasRequest = page.waitForRequest((request) => request.url().includes("areaIds="));
    await pickMany(page, "Zonas", 2);
    await areasRequest;
    await page.waitForLoadState("networkidle");

    const responsiblesRequest = page.waitForRequest((request) =>
      request.url().includes("responsibleIds="),
    );
    await pickMany(page, "Responsables");
    await responsiblesRequest;

    const mainTypesRequest = page.waitForRequest((request) =>
      request.url().includes("mainTypeIds="),
    );
    await pickMany(page, "Clasificación");
    await mainTypesRequest;
    await page.waitForLoadState("networkidle");

    // Lleva los filtros a la lista de hallazgos.
    await page.getByRole("button", { name: "Ir a Hallazgos" }).click();
    await expect(page).toHaveURL(
      /\/hallazgos\?manufacturingPlantId=\d+&startDate=.+&endDate=.+&mainTypeIds=.+&areaIds=.+&responsibleIds=.+/,
    );
    expect(errors).toEqual([]);
  });

  test("cada chip quita su filtro; el periodo no se puede quitar", async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackPageErrors(page);
    await choosePlantAndWait(page);
    await pickOption(page, "Periodo", "Este año");
    await page.waitForLoadState("networkidle");
    await pickMany(page, "Zonas", 2);
    await page.waitForLoadState("networkidle");
    await pickMany(page, "Responsables");
    await pickMany(page, "Clasificación");
    await pickMany(page, "Estatus");
    await page.waitForLoadState("networkidle");

    const toggle = page
      .getByRole("region", { name: "Filtros" })
      .getByRole("button", { name: /^Filtros/ });
    await toggle.click();
    const applied = page.getByRole("group", { name: "Filtros aplicados" });
    const removeIcons = applied.locator(".MuiChip-deleteIcon");
    // Estatus, planta, zonas, responsables y clasificación (el periodo, sin "x").
    await expect(removeIcons).toHaveCount(5);
    for (let i = 4; i >= 0; i--) {
      await removeIcons.nth(i).click();
      await page.waitForLoadState("networkidle");
    }
    await expect(removeIcons).toHaveCount(0);
    await expect(applied.locator(".MuiChip-root").filter({ hasText: "Periodo" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("filtra por varios estatus y los conserva al ir a Hallazgos", async ({ page }) => {
    await choosePlantAndWait(page);
    const request = page.waitForRequest((request) => {
      const url = new URL(request.url());
      return (
        url.pathname.endsWith("/dashboard/status-by-filters") &&
        url.searchParams.get("states") === "Abierto,En progreso"
      );
    });
    await pickMany(page, "Estatus", 2);
    await request;
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("region", { name: "Filtros" })
      .getByRole("button", { name: /^Filtros/ })
      .click();
    await expect(
      page
        .getByRole("region", { name: "Filtros" })
        .getByRole("button", { name: /^Estatus: Abierto, En progreso/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Ir a Hallazgos" }).click();
    await expect(page).toHaveURL(/states=Abierto%2CEn\+progreso/);
    await expect(
      page
        .getByRole("region", { name: "Filtros" })
        .getByRole("button", { name: /^Estatus: Abierto, En progreso/ }),
    ).toBeVisible();
  });

  // RUM reportaba "Interactive chart" como clic sin respuesta al tocar el
  // fondo o los ejes: el contenedor de Highcharts tiene tabindex="0".
  test("para RUM, el fondo de una gráfica no es control y sus rebanadas sí", async ({ page }) => {
    await choosePlantAndWait(page);
    const chart = charts(page).first();
    await expect(chart.locator(".highcharts-series .highcharts-point").first()).toBeVisible();

    const result = await chart.evaluate(
      (root, { control, cursor }) => {
        const background = root.querySelector(".highcharts-background");
        const axisLabel = root.querySelector(".highcharts-axis-labels text, .highcharts-subtitle");
        const point = root.querySelector(".highcharts-series .highcharts-point");
        const styled = point?.closest<SVGElement>(cursor);
        return {
          background: !!background?.closest(control),
          axisLabel: !!axisLabel?.closest(control),
          point: point?.closest(control) === point,
          pointCursor: styled?.style.cursor,
        };
      },
      { control: RUM_CONTROL_SELECTOR, cursor: CHART_CURSOR_SELECTOR },
    );
    expect(result).toEqual({
      background: false,
      axisLabel: false,
      point: true,
      // isClickableControl: la serie de la dona tiene clic.
      pointCursor: "pointer",
    });
  });

  // Antes el clic en una dona solo separaba la rebanada; ahora abre la lista
  // con ese estatus, zona o clasificación, conservando los demás filtros.
  test("el clic en las donas abre los hallazgos de esa parte", async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackPageErrors(page);
    // Los últimos 30 días (por omisión) de la base de desarrollo.
    await choosePlantAndWait(page);

    const cases = [
      { chart: 0, param: /[?&]states=[^&]+/ },
      { chart: 1, param: /[?&]areaIds=\d+/ },
      { chart: 2, param: /[?&]mainTypeIds=\d+/ },
    ];
    for (const { chart, param } of cases) {
      // La de clasificación se monta al acercarse (LazyChart).
      await charts(page).nth(chart).scrollIntoViewIfNeeded();
      const slice = charts(page).nth(chart).locator(".highcharts-series .highcharts-point").first();
      await clickOnShape(page, slice);
      await expect(page).toHaveURL(/\/hallazgos\?manufacturingPlantId=\d+&startDate=/);
      await expect(page).toHaveURL(param);
      await page.goBack();
      await page.waitForLoadState("networkidle");
    }
    expect(errors).toEqual([]);
  });

  // Antes un flujo desde "Sin zona" no hacía nada (clic sin respuesta en
  // RUM): ahora abre la lista de ese estatus con el filtro "Sin zona".
  test("el flujo desde 'Sin zona' abre los hallazgos sin zona de ese estatus", async ({ page }) => {
    test.setTimeout(90_000);
    await mockGet(page, "/dashboard/sankey-by-filters", {
      total: 3,
      startDate: "",
      endDate: "",
      nodes: [
        { id: "area:Sin zona", name: "Sin zona", column: 0, areaIds: [] },
        { id: "status:Cerrado", name: "Cerrado", column: 1 },
      ],
      links: [{ from: "area:Sin zona", to: "status:Cerrado", weight: 3 }],
    });
    await choosePlantAndWait(page);

    const chart = page.locator("[data-dashboard-export=chart]:has(.highcharts-sankey-series)");
    await expect(async () => {
      await page.mouse.wheel(0, 600);
      await expect(chart).toHaveCount(1, { timeout: 500 });
    }).toPass({ timeout: 30_000 });
    await page.waitForTimeout(1_000);
    const flow = chart.locator(
      ".highcharts-sankey-series path.highcharts-point:not(.highcharts-node)",
    );
    await clickOnShape(page, flow.first());

    await expect(page).toHaveURL(/\/hallazgos\?manufacturingPlantId=\d+&startDate=/);
    await expect(page).toHaveURL(/[?&]states=Cerrado(&|$)/);
    await expect(page).toHaveURL(/[?&]withoutArea=true(&|$)/);
    expect(new URL(page.url()).searchParams.has("areaIds")).toBe(false);
    await expect(page.getByText("Zonas: Sin zona").first()).toBeVisible();
  });

  test("el clic en el flujo y en las barras de responsables abre esos hallazgos", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = trackPageErrors(page);
    await choosePlantAndWait(page);

    const cases = [
      // Flujo zona -> estatus: un enlace lleva la zona y el estatus.
      {
        chart: page.locator("[data-dashboard-export=chart]:has(.highcharts-sankey-series)"),
        shape: ".highcharts-sankey-series path.highcharts-point:not(.highcharts-node)",
        params: [/[?&]areaIds=\d+/, /[?&]states=[^&]+/],
      },
      {
        chart: charts(page).filter({
          has: page.locator(".highcharts-title", { hasText: "Hallazgos por responsable" }),
        }),
        shape: ".highcharts-bar-series .highcharts-point",
        params: [/[?&]responsibleIds=\d+(&|$)/, /[?&]states=[^&]+/],
      },
    ];
    for (const { chart, shape, params } of cases) {
      // Se montan al acercarse (LazyChart): bajar hasta que aparezca.
      await expect(async () => {
        await page.mouse.wheel(0, 600);
        await expect(chart).toHaveCount(1, { timeout: 500 });
      }).toPass({ timeout: 30_000 });
      // Al terminar la animación; el primero que se pueda tocar (en el flujo
      // los enlaces se enciman y pueden ser delgados).
      await page.waitForTimeout(1_000);
      const index = await chart.locator(shape).evaluateAll((elements) =>
        elements.findIndex((element) => {
          element.scrollIntoView({ block: "center" });
          const box = element.getBoundingClientRect();
          for (let y = 0.02; y < 1; y += 0.02)
            for (let x = 0.02; x < 1; x += 0.02)
              if (
                document.elementFromPoint(box.left + box.width * x, box.top + box.height * y) ===
                element
              )
                return true;
          return false;
        }),
      );
      expect(index).toBeGreaterThanOrEqual(0);
      await clickOnShape(page, chart.locator(shape).nth(index));
      await expect(page).toHaveURL(/\/hallazgos\?manufacturingPlantId=\d+&startDate=/);
      for (const param of params) await expect(page).toHaveURL(param);
      await page.goBack();
      await page.waitForLoadState("networkidle");
    }
    expect(errors).toEqual([]);
  });

  // Antes eran íconos sueltos en la barra de filtros y el histórico tapaba la
  // pantalla (se salía con "Regresar"). Ahora son pestañas con nombre.
  test("las vistas son pestañas: gráficas, mapa de calor e histórico", async ({ page }) => {
    const errors = trackPageErrors(page);
    await countViewTransitions(page);
    await choosePlantAndWait(page);

    const tabs = page.getByRole("tablist", { name: "Vistas del dashboard" }).getByRole("tab");
    await expect(tabs).toHaveText([/^Gráficas/, /^Mapa de calor/, /^Histórico/]);
    const charts = page.getByRole("tab", { name: "Gráficas" });
    const heatmap = page.getByRole("tab", { name: "Mapa de calor" });
    const historical = page.getByRole("tab", { name: "Histórico" });
    await expect(charts).toHaveAttribute("aria-selected", "true");
    await expect(heatmap).toHaveAccessibleDescription(
      "Dónde se concentran los hallazgos en el plano",
    );
    // Los íconos de la barra de filtros ya no existen.
    const filters = page.getByRole("region", { name: "Filtros" });
    for (const name of ["Mapa de calor", "Histórico", "Gráficas"]) {
      await expect(filters.getByRole("button", { name })).toHaveCount(0);
    }

    await heatmap.click();
    const panel = page.getByRole("tabpanel");
    await expect(panel).toHaveAttribute("aria-labelledby", "dashboard-view-tab-1");
    await expect(page.getByText(/Planta: .+ \| Periodo: /)).toBeVisible();
    await page.waitForLoadState("networkidle");

    // El histórico conserva el encabezado y las pestañas, sin filtros ni
    // "Regresar" (no usa el periodo).
    await historical.click();
    await expect(panel).toHaveAttribute("aria-labelledby", "dashboard-view-tab-2");
    await expect(page.getByText("Carrera histórica de hallazgos por planta")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard de hallazgos" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Regresar" })).toHaveCount(0);
    await expect(filters).toHaveCount(0);
    await page.waitForLoadState("networkidle");

    // Teclado: flechas y Enter, como en cualquier pestaña.
    await historical.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(charts).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel).toHaveAttribute("aria-labelledby", "dashboard-view-tab-0");
    await expect(filters).toBeVisible();
    // Cada cambio de vista va con crossfade.
    expect(await viewTransitions(page)).toBe(3);
    expect(errors).toEqual([]);
  });

  test("el mapa de calor y el histórico muestran su esqueleto mientras cargan", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await choosePlantAndWait(page);

    // Se retienen las respuestas para ver la carga.
    const hold = async (path: string) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(
        (url) => url.pathname.endsWith(`/api/v1/dashboard${path}`),
        async (route) => {
          await held;
          await route.fallback();
        },
      );
      return release;
    };

    const releaseHeatmap = await hold("/heatmap-by-filters");
    await page.getByRole("tab", { name: "Mapa de calor" }).click();
    const heatmapLoading = page.getByRole("status", { name: "Cargando mapa de calor" });
    await expect(heatmapLoading).toBeVisible();
    releaseHeatmap();
    await expect(heatmapLoading).toHaveCount(0);
    await page.getByRole("tab", { name: "Gráficas" }).click();

    const releaseHistorical = await hold("/historical-by-month");
    await page.getByRole("tab", { name: "Histórico" }).click();
    const historicalLoading = page.getByRole("status", { name: "Cargando histórico" });
    await expect(historicalLoading).toBeVisible();
    // No se adelanta a decir que no hay datos.
    await expect(page.getByText("Sin datos históricos")).toHaveCount(0);
    releaseHistorical();
    await expect(page.getByText("Carrera histórica de hallazgos por planta")).toBeVisible();
    await expect(historicalLoading).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("descarga el informe PDF de las gráficas visibles", async ({ page }) => {
    test.setTimeout(120_000);
    // Labour illusion: cada paso que muestra el aviso mientras se arma (antes
    // solo giraba el ícono). Se anota cada cambio de texto.
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __pdfSteps: string[] }).__pdfSteps = seen;
      new MutationObserver(() => {
        const toast = document.querySelector("[data-pdf-step]");
        if (!toast) return;
        const entry = `${toast.getAttribute("data-pdf-step")}|${toast.children[1]?.textContent}`;
        if (seen.at(-1) !== entry) seen.push(entry);
      }).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    });
    await choosePlantAndWait(page);

    const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("button", { name: "Descargar informe PDF" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^Informe_Dashboard_\d{8}_\d{4}\.pdf$/);
    // Un PDF de verdad, con todas las gráficas: 2 por página como máximo
    // (una alta puede ocupar su propia página).
    const pdf = readFileSync(await download.path());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const visible = await page.locator("[data-dashboard-export=chart]").count();
    const content = pdf.toString("latin1");
    const pages = content.match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(visible).toBeGreaterThan(0);
    expect(pages.length).toBeGreaterThanOrEqual(Math.ceil(visible / 2));
    expect(pages.length).toBeLessThanOrEqual(visible);
    // Vectorial: sin imágenes, con el texto de las gráficas (antes, una foto
    // PNG por gráfica: ~45 MB y sin texto) y el "Total" HTML de las donas.
    expect(content).not.toMatch(/\/Subtype\s*\/Image/);
    expect(content).toContain("(Total) Tj");
    expect(pdf.length).toBeLessThan(2 * 1024 * 1024);

    // Los pasos, en orden; uno por gráfica agregada; y el aviso se va.
    const steps = await page.evaluate(
      () => (window as unknown as { __pdfSteps: string[] }).__pdfSteps,
    );
    const kinds = steps
      .map((entry) => entry.split("|")[0])
      .filter((kind, i, all) => kind !== all[i - 1]);
    expect(kinds).toEqual(["charts", "drawing", "preparing", "adding", "saving"]);
    expect(steps.filter((entry) => entry.startsWith("adding|"))).toEqual(
      Array.from({ length: visible }, (_, i) => `adding|Agregando gráfica ${i + 1} de ${visible}…`),
    );
    await expect(page.locator("[data-pdf-step]")).toHaveCount(0);
  });

  test("el informe PDF del mapa de calor lo incluye como imagen", async ({ page }) => {
    test.setTimeout(120_000);
    await choosePlantAndWait(page);
    await page.getByRole("tab", { name: "Mapa de calor" }).click();
    await expect(page.getByText(/Planta: .+ \| Periodo: /)).toBeVisible();
    await page.waitForLoadState("networkidle");

    const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("button", { name: "Descargar informe PDF" }).click();
    const pdf = readFileSync(await (await downloadPromise).path());

    // El plano con las marcas no es una gráfica: va como imagen (JPEG).
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toMatch(
      /\/Subtype\s*\/Image[\s\S]*?\/DCTDecode|\/DCTDecode[\s\S]*?\/Subtype\s*\/Image/,
    );
  });

  test("sin planta lleva a hallazgos sin filtros de planta", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Descargar informe PDF" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ir a Hallazgos" }).click();
    await expect(page).toHaveURL(/\/hallazgos\?startDate=/);
  });
});

// Al entrar ya se ven datos (M5) y la pantalla tiene un solo aviso (sin
// planta, sin hallazgos o error) en lugar de uno por gráfica.
const ddmmyyyy = (date: Date) =>
  [date.getDate(), date.getMonth() + 1]
    .map((n) => String(n).padStart(2, "0"))
    .concat(String(date.getFullYear()))
    .join("/");
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - (days - 1));
  return ddmmyyyy(date);
};

/** Peticiones de estatus (la que decide el estado de la pantalla). */
const statusRequests = (page: Page) => {
  const urls: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/api/v1/dashboard/status-by-filters")) {
      urls.push(url);
    }
  });
  return urls;
};

const charts = (page: Page) => page.locator("[data-dashboard-export=chart]");

test.describe("Dashboard: al entrar y estado de la pantalla", () => {
  test("por omisión, los últimos 30 días; con varias plantas pide elegir una y la recuerda", async ({
    page,
  }) => {
    const requests = statusRequests(page);
    await page.goto("/dashboard");
    const plants = await sessionPlants(page);
    test.skip(plants.length < 2, "El usuario de pruebas tiene una planta");

    // Sin planta: un solo aviso, sin gráficas ni consultas.
    await expect(page.getByText("Elige una planta")).toBeVisible();
    await expect(charts(page)).toHaveCount(0);
    expect(requests).toHaveLength(0);

    // Con o sin hallazgos en la base de desarrollo: se revisa la consulta.
    await pickOption(page, "Planta", plants[1].name);
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    expect(requests[0].searchParams.get("startDate")).toBe(daysAgo(30));
    expect(requests[0].searchParams.get("endDate")).toBe(ddmmyyyy(new Date()));

    // Al volver se propone la última planta elegida en este dispositivo.
    const before = requests.length;
    await page.goto("/dashboard");
    await expect
      .poll(() => requests[before]?.searchParams.get("manufacturingPlantId"))
      .toBe(String(plants[1].id));
    await expect(page.getByText("Elige una planta")).toHaveCount(0);
  });

  test("sin hallazgos en el periodo: un solo aviso y se puede ampliar a 3 meses", async ({
    page,
  }) => {
    const requests = statusRequests(page);
    await page.route(
      (url) => url.pathname.endsWith("/api/v1/dashboard/status-by-filters"),
      (route) =>
        route.fulfill({
          json: {
            total: 0,
            seriesData: [],
          },
        }),
    );
    await choosePlantAndWait(page);

    await expect(page.getByText("Sin hallazgos en este periodo")).toBeVisible();
    await expect(charts(page)).toHaveCount(0);
    // Sin gráficas no hay informe que descargar.
    await expect(page.getByRole("button", { name: "Descargar informe PDF" })).toHaveCount(0);
    // Antes cada gráfica decía lo suyo.
    await expect(page.getByText("Seleccione planta, fecha inicio y fecha fin")).toHaveCount(0);

    // El atajo "Últimos 3 meses" del control de periodo (antes, 90 días).
    await page.getByRole("button", { name: "Ver últimos 3 meses" }).click();
    const today = new Date();
    await expect
      .poll(() => requests.at(-1)?.searchParams.get("startDate"))
      .toBe(ddmmyyyy(new Date(today.getFullYear(), today.getMonth() - 2, 1)));
    await expect(page.getByRole("combobox", { name: "Periodo" })).toHaveText("Últimos 3 meses");
  });

  test("encabezado con el periodo y su comparación, e indicadores con su variación", async ({
    page,
  }) => {
    // Últimos 30 días (por omisión) contra los 30 previos, como el análisis
    // EPP; la API calcula la comparación.
    const iso = (date: Date) =>
      [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-");
    const shift = (days: number) => {
      const date = new Date();
      date.setDate(date.getDate() - days);
      return date;
    };
    const series = (open: number, inProgress: number, closed: number) => [
      { name: "Abierto", y: open },
      { name: "En progreso", y: inProgress },
      { name: "Cerrado", y: closed },
      { name: "Cancelado", y: 0 },
    ];
    await page.route(
      (url) => url.pathname.endsWith("/api/v1/dashboard/status-by-filters"),
      (route) =>
        route.fulfill({
          json: {
            total: 10,
            seriesData: series(4, 1, 5),
            periodo: {
              actual: { desde: iso(shift(29)), hasta: iso(shift(0)) },
              anterior: { desde: "2020-01-01", hasta: "2020-01-30" },
            },
            anterior: { total: 8, seriesData: series(6, 0, 2) },
          },
        }),
    );
    await choosePlantAndWait(page);

    // Título visible (antes solo para lectores de pantalla) y la leyenda.
    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard de hallazgos" }),
    ).toBeVisible();
    await expect(page.getByText(/ comparado con 1–30 ene 2020$/)).toBeVisible();

    const indicators = page.getByRole("region", {
      name: "Indicadores del periodo",
    });
    const tile = (label: string) =>
      indicators.locator(".MuiPaper-root").filter({ has: page.getByText(label, { exact: true }) });
    await expect(tile("Hallazgos")).toContainText("10");
    await expect(tile("Hallazgos")).toContainText("25.0%");
    // Abiertos bajan (6 → 4): bueno, en verde.
    await expect(tile("Abiertos").getByLabel("Bajó 33.3% contra 1–30 ene 2020")).toBeVisible();
    // % de cierre: 50 % contra 25 %, en puntos.
    await expect(tile("% de cierre")).toContainText("50.0%");
    await expect(tile("% de cierre")).toContainText("25.0 pts");
    await expect(tile("% de cierre")).toContainText("5 de 10 cerrados");
  });

  test("si falla la consulta: un solo error con Reintentar", async ({ page }) => {
    let fail = true;
    await page.route(
      (url) => url.pathname.endsWith("/api/v1/dashboard/status-by-filters"),
      (route) =>
        fail ? route.fulfill({ status: 500, json: { statusCode: 500 } }) : route.fallback(),
    );
    await choosePlantAndWait(page);

    const error = page.getByRole("alert").filter({ hasText: "No se pudo cargar" });
    await expect(error).toHaveCount(1);
    await expect(charts(page)).toHaveCount(0);

    fail = false;
    await error.getByRole("button", { name: "Reintentar" }).click();
    await expect(charts(page).first()).toBeVisible();
  });

  test.describe("en celular", () => {
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    test("los filtros no quedan fijos, nada se desplaza de lado y las donas no cortan etiquetas", async ({
      page,
    }) => {
      await choosePlantAndWait(page);
      await expect(charts(page).first()).toBeVisible();

      const bar = page.getByRole("region", { name: "Filtros" });
      const position = await bar.evaluate(
        (element) => getComputedStyle(element.parentElement!).position,
      );
      expect(position).not.toBe("sticky");

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      // Dona de estatus: la leyenda lleva cantidad y porcentaje, y no hay
      // etiquetas afuera de la dona.
      const status = charts(page).first();
      await expect(status.locator(".highcharts-legend")).toContainText(/\d+ \(\d+%\)/);
      await expect(status.locator(".highcharts-data-label")).toHaveCount(0);
    });
  });
});

// En modo oscuro las gráficas tienen texto claro; el PDF es papel blanco y
// antes ese texto casi no se leía. Ahora se pasa a tonos oscuros.
test.describe("Dashboard: informe PDF en modo oscuro", () => {
  test.use({ colorScheme: "dark" });

  test("el texto de las gráficas sale oscuro y legible", async ({ page }) => {
    test.setTimeout(120_000);
    await choosePlantAndWait(page);

    const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("button", { name: "Descargar informe PDF" }).click();
    const content = readFileSync(await (await downloadPromise).path()).toString("latin1");

    // Color de relleno de cada bloque de texto del PDF (BT … r g b rg … ET).
    const textColors = [...content.matchAll(/BT[\s\S]*?ET/g)]
      .map((block) => block[0].match(/([\d.]+) ([\d.]+) ([\d.]+) rg/))
      .filter((match): match is RegExpMatchArray => !!match)
      .map((match) => match.slice(1, 4).map(Number));
    expect(textColors.length).toBeGreaterThan(20);
    // Luminancia aproximada: ningún texto claro (el blanco del tema oscuro era 1).
    const lightest = Math.max(
      ...textColors.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b),
    );
    expect(lightest).toBeLessThan(0.65);
  });
});

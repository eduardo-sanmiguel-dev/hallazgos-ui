import type { Page } from "@playwright/test";

import { mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import {
  countViewTransitions,
  recordSharedNames,
  sharedSnapshots,
  trackPageErrors,
  viewTransitions,
  waitForPageEnter,
} from "./support/ui";

// Análisis de datos EPP: solo administradores; sin precios capturados en la
// planta no se muestra nada de gasto; el periodo lo elige el usuario (la API
// calcula la comparación); pestaña "Fuera de rango" por equipo y persona.
// La API se simula.

const PLANT = { id: 1, name: "Planta E2E" };

const biData = (hasPrices: boolean, tracksDeliveryFrequency = true) => ({
  hasPrices,
  tracksDeliveryFrequency,
  kpis: {
    periodo: {
      actual: { desde: "2026-10-01", hasta: "2026-10-22" },
      anterior: { desde: "2026-09-01", hasta: "2026-09-22" },
    },
    actual: {
      gasto: 1200,
      unidades: 10,
      entregas: 8,
      fueraDeRango: 2,
      empleados: 4,
      primeraVez: 3,
    },
    anterior: {
      gasto: 800,
      unidades: 6,
      entregas: 5,
      fueraDeRango: 0,
      empleados: 2,
      primeraVez: 1,
    },
    promedioGlobal: 250,
  },
  chart1: [],
  chart3: [],
  chart4: [],
  chart8: [],
  chart9: [],
});

const asUser = (page: Page, role: string) =>
  mockGet(page, "/users/get-information-current-user", {
    id: 7401,
    name: "E2E Rol",
    email: "e2e-rol@example.com",
    role,
    isActive: true,
    manufacturingPlants: [PLANT],
    zones: [],
  });

const openAnalysis = async (page: Page, hasPrices: boolean, tracksDeliveryFrequency = true) => {
  await mockGet(
    page,
    "/dashboard/business-intelligence/epp",
    biData(hasPrices, tracksDeliveryFrequency),
  );
  await page.goto("/business-intelligence/epp");
  await expect(page.getByRole("tab", { name: "Entregas" })).toBeVisible();
};

/**
 * Tarjeta del indicador con esa etiqueta. Los indicadores van antes de las
 * pestañas: la primera coincidencia es el KPI y no una gráfica con el mismo
 * título (p. ej. "Gasto promedio por colaborador").
 */
const kpi = (page: Page, label: string) =>
  page
    .locator(".MuiPaper-root")
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();

/** Fuera de rango simulado: dos equipos, Ana (2) y Beto (3), y el detalle de Ana. */
const mockOutOfRange = async (page: Page) => {
  const employee = (
    employeeId: number,
    name: string,
    equipmentId: number,
    equipmentName: string,
    outOfRange: number,
    averageDaysEarly: number | null,
  ) => ({
    employeeId,
    name,
    code: String(employeeId * 100),
    area: "Producción",
    position: "Operador",
    equipmentId,
    equipmentName,
    deliveries: 3,
    outOfRange,
    averageDaysEarly,
    lastDelivery: "2026-10-20",
  });
  await mockGet(page, "/dashboard/business-intelligence/epp/out-of-range", {
    periodo: { desde: "2026-10-01", hasta: "2026-10-22" },
    byEquipment: [
      {
        equipmentId: 10,
        equipmentName: "E2E Guante",
        deliveries: 6,
        outOfRange: 4,
        employees: 2,
        averageDaysEarly: 8,
      },
      {
        equipmentId: 20,
        equipmentName: "E2E Bota",
        deliveries: 3,
        outOfRange: 1,
        employees: 1,
        averageDaysEarly: 40,
      },
    ],
    byEmployeeEquipment: [
      employee(1, "E2E Ana", 10, "E2E Guante", 1, 5),
      employee(1, "E2E Ana", 20, "E2E Bota", 1, 40),
      employee(2, "E2E Beto", 10, "E2E Guante", 3, 9),
    ],
  });
  await mockGet(page, "/dashboard/business-intelligence/epp/employees/1", {
    periodo: { desde: "2026-10-01", hasta: "2026-10-22" },
    employee: {
      id: 1,
      name: "E2E Ana",
      code: "100",
      area: "Producción",
      position: "Operador",
    },
    deliveries: [
      {
        id: 91,
        date: "2026-10-20",
        equipmentName: "E2E Bota",
        quantity: 1,
        frequencyDays: 365,
        previousDelivery: "2026-03-01",
        outOfRange: true,
        daysEarly: 40,
        registeredBy: "E2E Registró",
      },
      {
        id: 90,
        date: "2026-10-02",
        equipmentName: "E2E Guante",
        quantity: 1,
        frequencyDays: 15,
        previousDelivery: null,
        outOfRange: false,
        daysEarly: null,
        registeredBy: "E2E Registró",
      },
    ],
  });
};

test.describe("Análisis de datos EPP", () => {
  test("un usuario que no es administrador no lo ve ni puede abrirlo", async ({ page }) => {
    await asUser(page, "General");
    let requested = false;
    page.on("request", (request) => {
      if (request.url().includes("/business-intelligence/epp?")) requested = true;
    });

    // Antes redirigía al dashboard; ahora dice que no tiene acceso, igual
    // que el resto de páginas ocultas del menú.
    await page.goto("/business-intelligence/epp");
    await expect(page.getByText("No tienes acceso a esta sección")).toBeVisible();
    expect(requested).toBe(false);

    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(
      page.getByRole("navigation", { name: "Menú principal" }).getByText("Análisis de datos"),
    ).toHaveCount(0);
  });

  test("con precios: gasto y entregas, comparando los mismos días", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openAnalysis(page, true);

    await expect(page.getByText("1–22 oct 2026 comparado con 1–22 sep 2026")).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText([/^Gasto/, /^Entregas/, /^Fuera de rango/]);

    // Fuera de rango: 2 de 8 = 25 %; promedio por colaborador: 1200 / 4.
    await expect(kpi(page, "Entregas fuera de rango")).toContainText("25.0%");
    await expect(kpi(page, "Gasto promedio por colaborador")).toContainText("$300");
    await expect(kpi(page, "Primera entrega de EPP")).toContainText("3");

    // Eliminados: cobertura, precio vigente y equipos de colaboradores nuevos.
    for (const removed of [
      "Cobertura",
      "Precio vigente por equipo",
      "Equipos entregados a colaboradores nuevos",
    ]) {
      await expect(page.getByText(removed)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test("sin precios oculta lo de gasto y avisa por qué", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openAnalysis(page, false);

    await expect(page.getByText(/no tienen precio registrado/)).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText([/^Entregas/, /^Fuera de rango/]);
    await expect(page.getByText("Gasto", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Gasto promedio por colaborador")).toHaveCount(0);

    // Lo que no depende de precios sigue disponible.
    await expect(page.getByText("Unidades entregadas")).toBeVisible();
    await expect(page.getByText("Entregas fuera de rango")).toBeVisible();

    // El aviso lleva a Equipos (antes solo lo mencionaba).
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /no tienen precio registrado/ })
        .getByRole("link", { name: "Equipos" }),
    ).toHaveAttribute("href", "/equipments");
    expect(errors).toEqual([]);
  });

  test("grupos como tarjetas: se ven, dicen qué contienen y siguen siendo pestañas", async ({
    page,
  }) => {
    await openAnalysis(page, true);
    await expect(page.getByText("Elige qué analizar")).toBeVisible();

    const gasto = page.getByRole("tab", { name: "Gasto", exact: true });
    const entregas = page.getByRole("tab", { name: "Entregas", exact: true });
    // Nombre corto y, como descripción, qué hay en el grupo.
    await expect(entregas).toHaveAccessibleDescription("Qué se entregó y a cuántos colaboradores");
    await expect(gasto).toHaveAttribute("aria-selected", "true");

    // Tarjeta con borde y fondo propio (antes, texto sobre el fondo gris).
    const box = await entregas.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        border: style.borderTopWidth,
        background: style.backgroundColor,
      };
    });
    expect(box.border).toBe("1px");
    expect(box.background).not.toBe("rgba(0, 0, 0, 0)");

    // Teclado: las flechas cambian de grupo, como en las pestañas.
    await gasto.focus();
    await page.keyboard.press("ArrowRight");
    await expect(entregas).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(entregas).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "epp-group-tab-1");
  });

  // Antes el panel nuevo aparecía de golpe; ahora se funde con el anterior.
  test.describe("cambio de grupo con crossfade", () => {
    test("cambiar de grupo funde el panel anterior con el nuevo", async ({ page }) => {
      const errors = trackPageErrors(page);
      await countViewTransitions(page);
      await openAnalysis(page, true);

      await page.getByRole("tab", { name: "Entregas", exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveAttribute(
        "aria-labelledby",
        "epp-group-tab-1",
      );
      expect(await viewTransitions(page)).toBe(1);

      // Cambios seguidos: cada uno interrumpe al anterior sin errores.
      await page.getByRole("tab", { name: "Gasto", exact: true }).click();
      await page.getByRole("tab", { name: "Fuera de rango" }).click();
      await expect(page.getByRole("tabpanel")).toHaveAttribute(
        "aria-labelledby",
        "epp-group-tab-2",
      );
      expect(await viewTransitions(page)).toBe(3);
      expect(errors).toEqual([]);
    });

    test("con 'reducir movimiento' cambia sin transición", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await countViewTransitions(page);
      await openAnalysis(page, true);

      await page.getByRole("tab", { name: "Entregas", exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveAttribute(
        "aria-labelledby",
        "epp-group-tab-1",
      );
      expect(await viewTransitions(page)).toBe(0);
    });
  });

  test("indicadores: variación en pastilla y comparación corta", async ({ page }) => {
    await openAnalysis(page, true);
    const units = kpi(page, "Unidades entregadas");
    // 10 contra 6: +66.7 %. El rango ya está bajo el título; en la tarjeta,
    // "vs periodo anterior" (antes, el rango en cada indicador).
    await expect(units).toContainText("66.7%");
    await expect(units).toContainText("vs periodo anterior");
    await expect(units).not.toContainText("1–22 sep 2026");
    // Para lectores de pantalla, la comparación completa.
    await expect(units.getByLabel("Subió 66.7% contra 1–22 sep 2026")).toBeVisible();
    // Fuera de rango sube: en rojo (malo).
    await expect(kpi(page, "Entregas fuera de rango").getByText("25.0 pts")).toHaveCSS(
      "color",
      "rgb(211, 47, 47)",
    );
  });

  test.describe("dígitos en rotación de los indicadores", () => {
    // Transiciones de las columnas de dígitos (::before) de "Unidades
    // entregadas", desde la primera carga.
    const trackRolls = (page: Page) =>
      page.addInitScript(() => {
        const w = window as unknown as { __rolls: string[] };
        const v = window as unknown as { __rolls: string[]; __rollsWhileEntering: number };
        v.__rollsWhileEntering = 0;
        w.__rolls = [];
        document.addEventListener("transitionrun", (event) => {
          const target = event.target as Element;
          if (
            target.closest?.("[data-rolling-value]") &&
            target.closest(".MuiPaper-root")?.textContent?.includes("Unidades entregadas")
          ) {
            // Gira mientras su tarjeta (u otra que la contiene) sigue entrando.
            const entering = (target.closest(".MuiPaper-root")?.getAnimations() ?? []).some(
              (animation) => animation.id === "page-enter" && animation.playState === "running",
            );
            if (entering) v.__rollsWhileEntering++;
            w.__rolls.push(`${target.getAttribute("data-digit")}${event.pseudoElement}`);
          }
        });
      });
    const rolls = (page: Page) =>
      page.evaluate(() => (window as unknown as { __rolls: string[] }).__rolls);

    // Mes anterior: 12 unidades en lugar de 10.
    const changePeriod = async (page: Page) => {
      const data = biData(true);
      data.kpis.actual = { ...data.kpis.actual, unidades: 12 };
      await mockGet(page, "/dashboard/business-intelligence/epp", data);
      await page.getByRole("combobox", { name: "Periodo" }).click();
      await page.getByRole("option", { name: "Mes anterior" }).click();
    };

    test("giran al cargar y, al cambiar el periodo, solo los dígitos que cambian", async ({
      page,
    }) => {
      await trackRolls(page);
      await openAnalysis(page, true);
      const units = kpi(page, "Unidades entregadas");
      await expect(units.locator("p:has([data-rolling-value])")).toHaveText("10");
      // Al cargar, cada dígito gira desde 0 (el 0 de las unidades ya está).
      await expect.poll(() => rolls(page)).toEqual(["1::before"]);

      await changePeriod(page);
      await expect(units.locator("p:has([data-rolling-value])")).toHaveText("12");
      // Solo las unidades (0 → 2); las decenas siguen en 1.
      await expect.poll(() => rolls(page)).toEqual(["1::before", "2::before"]);
      // Las columnas quedan en el valor final y no forman parte del texto:
      // el lector de pantalla lee "12" una vez.
      await expect(units.locator("[data-digit]")).toHaveCount(2);
      expect(
        await units
          .locator("[data-digit]")
          .evaluateAll((digits) => digits.map((digit) => digit.getAttribute("data-digit"))),
      ).toEqual(["1", "2"]);
      await expect(units.locator("[data-rolling-value]")).toHaveAttribute("aria-hidden", "true");
      // Al terminar de girar, cada columna queda en su dígito (renglones de
      // la altura del dígito).
      const settledAt = (digit: string) =>
        units.locator(`[data-digit="${digit}"]`).evaluate((element) => {
          const { m42 } = new DOMMatrix(getComputedStyle(element, "::before").transform);
          return Math.round(m42 / element.getBoundingClientRect().height);
        });
      await expect.poll(() => settledAt("1")).toBe(-1);
      await expect.poll(() => settledAt("2")).toBe(-2);
    });

    test("al entrar por el menú esperan a que la tarjeta termine de entrar", async ({ page }) => {
      await trackRolls(page);
      await mockGet(page, "/dashboard/business-intelligence/epp", biData(true));
      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page
        .getByRole("navigation", { name: "Menú principal" })
        // Se llama por su tooltip; la primera es la sección EPP (entregas), la
        // segunda, Análisis de datos → EPP.
        .getByRole("button", { name: "Equipos de protección personal", exact: true })
        .last()
        .click();
      await expect(page).toHaveURL(/\/business-intelligence\/epp$/);

      // Gira una vez y nunca mientras la tarjeta entra (si los datos tardan
      // más que la entrada de la pantalla, la tarjeta ya no entra animada y
      // gira de inmediato).
      await expect.poll(() => rolls(page)).toEqual(["1::before"]);
      expect(
        await page.evaluate(
          () => (window as unknown as { __rollsWhileEntering: number }).__rollsWhileEntering,
        ),
      ).toBe(0);
    });

    test("con 'reducir movimiento' ni carga ni cambia girando", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await trackRolls(page);
      await openAnalysis(page, true);
      const units = kpi(page, "Unidades entregadas");
      await expect(units.locator("p:has([data-rolling-value])")).toHaveText("10");

      await changePeriod(page);
      await expect(units.locator("p:has([data-rolling-value])")).toHaveText("12");
      await expect(units.locator('[data-digit="2"]')).toBeVisible();
      expect(await rolls(page)).toEqual([]);
    });
  });

  test("el periodo elegido se envía a la API", async ({ page }) => {
    const periods: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (
        // Solo la API (la página tiene la misma ruta).
        url.pathname.endsWith("/api/v1/dashboard/business-intelligence/epp")
      ) {
        periods.push(`${url.searchParams.get("startDate")}-${url.searchParams.get("endDate")}`);
      }
    });
    await openAnalysis(page, true);

    const pad = (n: number) => String(n).padStart(2, "0");
    const ddmmyyyy = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    const today = new Date();
    const thirtyDays = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    // Por omisión: los últimos 30 días (antes, este mes a la fecha).
    await expect.poll(() => periods[0]).toBe(`${ddmmyyyy(thirtyDays)}-${ddmmyyyy(today)}`);
    await expect(page.getByRole("combobox", { name: "Periodo" })).toHaveText("Últimos 30 días");

    await page.getByRole("combobox", { name: "Periodo" }).click();
    await page.getByRole("option", { name: "Mes anterior" }).click();
    const lastMonth = [
      new Date(today.getFullYear(), today.getMonth() - 1, 1),
      new Date(today.getFullYear(), today.getMonth(), 0),
    ];
    await expect
      .poll(() => periods.at(-1))
      .toBe(`${ddmmyyyy(lastMonth[0])}-${ddmmyyyy(lastMonth[1])}`);

    // Personalizado muestra las fechas, partiendo del rango anterior.
    await page.getByRole("combobox", { name: "Periodo" }).click();
    await page.getByRole("option", { name: "Personalizado" }).click();
    await expect(page.getByRole("group", { name: "Desde" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Hasta" })).toBeVisible();
  });

  test("fuera de rango: por equipo, a quién y el detalle por persona", async ({ page }) => {
    const errors = trackPageErrors(page);
    await mockOutOfRange(page);
    await openAnalysis(page, false);
    await page.getByRole("tab", { name: "Fuera de rango" }).click();

    // Exacto: el nombre oculto de la gráfica también lo menciona.
    await expect(
      page.getByText("Equipos más entregados fuera de rango", { exact: true }),
    ).toBeVisible();
    // La gráfica se anuncia con su título y remite a la vista de tabla; ese
    // nombre no se ve (el título visible es el de la tarjeta).
    await expect(
      page.getByRole("img", {
        name: "Gráfica: Equipos más entregados fuera de rango. Los datos están en la vista de tabla (botón «Ver tabla»).",
      }),
    ).toBeVisible();
    await expect(page.getByText(/^Gráfica: /).first()).toBeHidden();
    const ranking = page.getByRole("region", {
      name: "Colaboradores con más entregas fuera de rango",
    });
    const names = () => ranking.getByRole("row").filter({ hasText: "E2E" }).allInnerTexts();

    // Todos los equipos: Beto (3) antes que Ana (2).
    await expect.poll(async () => (await names()).length).toBe(2);
    expect((await names())[0]).toContain("E2E Beto");

    // Elegir un equipo filtra a quién se le entregó.
    await ranking.getByRole("combobox", { name: "Equipo" }).click();
    await page.getByRole("option", { name: "E2E Bota" }).click();
    await expect.poll(async () => (await names()).length).toBe(1);
    expect((await names())[0]).toContain("E2E Ana");
    await ranking.getByRole("combobox", { name: "Equipo" }).click();
    await page.getByRole("option", { name: "Todos los equipos" }).click();

    // Búsqueda por nombre.
    await ranking.getByLabel("Buscar colaborador").fill("beto");
    await expect.poll(async () => (await names()).length).toBe(1);
    await ranking.getByLabel("Buscar colaborador").fill("");

    // Como las tablas del sistema: encabezado en verde tenue (StyledTableCell).
    const headerBackground = (locator: ReturnType<Page["locator"]>) =>
      locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    const systemHeader = await headerBackground(
      ranking.getByRole("columnheader", { name: "Colaborador" }),
    );
    expect(systemHeader).not.toBe("rgba(0, 0, 0, 0)");
    // Detalle de la persona: qué equipos pide y cuánto antes.
    await ranking.getByRole("row", { name: "Ver detalle de E2E Ana" }).click();
    const dialog = page.getByRole("dialog", { name: /E2E Ana/ });
    await expect(dialog.getByText("Fuera de rango · 40 días antes")).toBeVisible();
    await expect(dialog.getByText("E2E Registró").first()).toBeVisible();
    await expect(dialog).toContainText("1 de 2 entregas fuera de rango");
    const deliveries = dialog.getByRole("table", {
      name: "Entregas del periodo",
    });
    expect(await headerBackground(deliveries.getByRole("columnheader", { name: "Fecha" }))).toBe(
      systemHeader,
    );
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("sin frecuencias de entrega oculta lo de fuera de rango (como México)", async ({ page }) => {
    const errors = trackPageErrors(page);
    let outOfRangeRequested = false;
    page.on("request", (request) => {
      if (request.url().includes("/business-intelligence/epp/out-of-range"))
        outOfRangeRequested = true;
    });
    await openAnalysis(page, true, false);

    await expect(page.getByText(/no tiene frecuencia de entrega/)).toBeVisible();
    await expect(page.getByRole("tab")).toHaveText([/^Gasto/, /^Entregas/]);
    // exact: el aviso también menciona "entregas fuera de rango".
    await expect(page.getByText("Entregas fuera de rango", { exact: true })).toHaveCount(0);

    // En "Entregas" no está la gráfica en rango / fuera de rango.
    await page.getByRole("tab", { name: "Entregas" }).click();
    await expect(page.getByText("Colaboradores con entrega por mes")).toBeVisible();
    await expect(page.getByText("Entregas en rango vs fuera de rango")).toHaveCount(0);
    expect(outOfRangeRequested).toBe(false);
    expect(errors).toEqual([]);
  });

  test("sin precios ni frecuencias: un solo aviso con ambos motivos", async ({ page }) => {
    await openAnalysis(page, false, false);

    await expect(page.getByText(/no tienen precio ni frecuencia de entrega/)).toBeVisible();
    // Solo avisos de MUI (Next.js agrega su propio role="alert").
    await expect(page.locator(".MuiAlert-root")).toHaveCount(1);
    await expect(page.getByRole("tab")).toHaveText([/^Entregas/]);
  });
});

// Estado de la pantalla y planta propuesta (M5).
test.describe("Análisis de datos EPP: al entrar y estado de la pantalla", () => {
  const PLANTS = [PLANT, { id: 2, name: "Planta E2E Dos" }];

  const asAdminWithPlants = (page: Page) =>
    mockGet(page, "/users/get-information-current-user", {
      id: 7402,
      name: "E2E Admin",
      email: "e2e-admin@example.com",
      role: "Administrador",
      isActive: true,
      manufacturingPlants: PLANTS,
      zones: [],
    });

  /** Plantas y periodos pedidos a la API, en orden. */
  const biRequests = (page: Page) => {
    const urls: URL[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith("/api/v1/dashboard/business-intelligence/epp")) {
        urls.push(url);
      }
    });
    return urls;
  };

  test("propone la última planta elegida en este dispositivo", async ({ page }) => {
    await asAdminWithPlants(page);
    await mockGet(page, "/dashboard/business-intelligence/epp", biData(true));
    const requests = biRequests(page);
    await page.goto("/business-intelligence/epp");
    // Sin historial, la primera (como antes).
    await expect.poll(() => requests[0]?.searchParams.get("manufacturingPlantId")).toBe("1");

    await page.getByRole("combobox", { name: "Planta", exact: true }).click();
    await page.getByRole("option", { name: "Planta E2E Dos" }).click();
    await expect.poll(() => requests.at(-1)?.searchParams.get("manufacturingPlantId")).toBe("2");

    const before = requests.length;
    await page.goto("/business-intelligence/epp");
    await expect.poll(() => requests[before]?.searchParams.get("manufacturingPlantId")).toBe("2");
  });

  test("sin entregas en el periodo: un solo aviso y se puede ampliar a 3 meses", async ({
    page,
  }) => {
    const data = biData(true);
    data.kpis.actual = { ...data.kpis.actual, entregas: 0, unidades: 0 };
    await mockGet(page, "/dashboard/business-intelligence/epp", data);
    const requests = biRequests(page);
    await page.goto("/business-intelligence/epp");

    await expect(page.getByText("Sin entregas de EPP en este periodo")).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    // Los indicadores se quedan: comparan con el periodo anterior.
    await expect(kpi(page, "Unidades entregadas")).toBeVisible();

    await page.getByRole("button", { name: "Ver los últimos 3 meses" }).click();
    await expect(page.getByRole("combobox", { name: "Periodo" })).toHaveText("Últimos 3 meses");
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
    await expect
      .poll(() => requests.at(-1)?.searchParams.get("startDate"))
      .toBe(`01/${pad(start.getMonth() + 1)}/${start.getFullYear()}`);
  });

  test("si falla la consulta: error con Reintentar (antes, cargando para siempre)", async ({
    page,
  }) => {
    let fail = true;
    await page.route(
      (url) => url.pathname.endsWith("/api/v1/dashboard/business-intelligence/epp"),
      (route) =>
        fail
          ? route.fulfill({ status: 500, json: { statusCode: 500 } })
          : route.fulfill({ json: biData(true) }),
    );
    await page.goto("/business-intelligence/epp");

    const error = page.getByRole("alert").filter({ hasText: "No se pudo cargar" });
    await expect(error).toBeVisible();
    fail = false;
    await error.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByRole("tab", { name: "Entregas" })).toBeVisible();
  });

  test.describe("en celular", () => {
    test.use({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    test("fuera de rango: ranking y entregas en tarjetas, sin tabla ancha", async ({ page }) => {
      await mockOutOfRange(page);
      await openAnalysis(page, false);
      await page.getByRole("tab", { name: "Fuera de rango" }).click();

      const ranking = page.getByRole("list", {
        name: "Colaboradores con más entregas fuera de rango",
      });
      await expect(ranking.getByRole("listitem")).toHaveCount(2);
      await expect(ranking.getByRole("listitem").first()).toContainText(
        "3 fuera de rango · 100.0%",
      );
      await ranking.getByRole("button", { name: "Ver detalle de E2E Ana" }).click();

      const dialog = page.getByRole("dialog", { name: /E2E Ana/ });
      const deliveries = dialog.getByRole("list", {
        name: "Entregas del periodo",
      });
      await expect(deliveries.getByRole("listitem")).toHaveCount(2);
      await expect(deliveries).toContainText("Fuera de rango · 40 días antes");
      await expect(dialog.getByRole("table")).toHaveCount(0);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("indicadores de dos en dos y nada se desplaza de lado", async ({ page }) => {
      await openAnalysis(page, true);
      await waitForPageEnter(page);
      const first = await kpi(page, "Gasto").boundingBox();
      const second = await kpi(page, "Unidades entregadas").boundingBox();
      expect(Math.round(first!.y)).toBe(Math.round(second!.y));
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
});

test.describe("Análisis de EPP: vista de tabla", () => {
  test("cada gráfica se puede ver como tabla y volver a la gráfica", async ({ page }) => {
    const errors = trackPageErrors(page);
    await mockOutOfRange(page);
    // Filas en cada gráfica (en las demás pruebas van vacías).
    const month = (mes_label: string, mes: string) => ({ mes_label, mes, mes_date: mes });
    await mockGet(page, "/dashboard/business-intelligence/epp", {
      ...biData(true),
      chart1: [
        {
          equipment_name: "Casco",
          gasto_mes_actual: "500",
          unidades_mes_actual: "5",
          gasto_mes_anterior: "300",
          unidades_mes_anterior: "3",
        },
        {
          equipment_name: "Guante",
          gasto_mes_actual: "700",
          unidades_mes_actual: "5",
          gasto_mes_anterior: "500",
          unidades_mes_anterior: "3",
        },
      ],
      chart3: [
        {
          ...month("2026-09", "2026-09-01"),
          total_entregas: "5",
          fuera_de_rango: "1",
          en_rango: "4",
          pct_fuera_de_rango: "20",
        },
        {
          ...month("2026-10", "2026-10-01"),
          total_entregas: "8",
          fuera_de_rango: "2",
          en_rango: "6",
          pct_fuera_de_rango: "25",
        },
      ],
      chart4: [
        {
          equipment_name: "Casco",
          unidades_mes_actual: "5",
          unidades_mes_anterior: "3",
          empleados_mes_actual: "2",
          empleados_mes_anterior: "1",
        },
        {
          equipment_name: "Guante",
          unidades_mes_actual: "7",
          unidades_mes_anterior: "2",
          empleados_mes_actual: "3",
          empleados_mes_anterior: "1",
        },
      ],
      chart8: [
        {
          ...month("2026-10", "2026-10-01"),
          empleados_con_entrega: "4",
          gasto_total: "1200",
          gasto_promedio_por_empleado: "300",
          unidades_total: "10",
        },
      ],
      chart9: [
        { equipment_name: "Casco", gasto_total: "500", unidades_total: "5", pct_del_total: "41.7" },
        {
          equipment_name: "Guante",
          gasto_total: "700",
          unidades_total: "5",
          pct_del_total: "58.3",
        },
      ],
    });
    await page.goto("/business-intelligence/epp");
    await expect(page.getByRole("tab", { name: "Entregas" })).toBeVisible();

    for (const tab of ["Gasto", "Entregas", "Fuera de rango"]) {
      const tabButton = page.getByRole("tab", { name: new RegExp(`^${tab}`) });
      await tabButton.click();
      const panel = page.getByRole("tabpanel");
      // Con el crossfade el panel cambia un cuadro después del clic: contar
      // antes leería los botones del panel anterior.
      await expect(panel).toHaveAttribute(
        "aria-labelledby",
        (await tabButton.getAttribute("id")) ?? "",
      );
      const toTable = panel.getByRole("button", { name: "Ver tabla" });
      await expect(toTable.first()).toBeVisible();
      const charts = await toTable.count();
      // Algunas pestañas ya traen una tabla fija (p. ej. el ranking).
      const fixed = await panel.getByRole("table").count();
      for (let i = 0; i < charts; i++) {
        await toTable.nth(i).click();
      }
      await expect(panel.getByRole("table")).toHaveCount(fixed + charts);
      await panel.getByRole("button", { name: "Ver gráfica" }).first().click();
      await expect(panel.getByRole("table")).toHaveCount(fixed + charts - 1);
    }
    expect(errors).toEqual([]);
  });
});

// Shared element al abrir el detalle de una persona del ranking: su nombre
// viaja de la fila al título del diálogo; en celular, la tarjeta además crece
// hasta ser el diálogo. Al cerrar, el camino inverso.
test.describe("Análisis de EPP: el detalle de una persona viene de su fila", () => {
  // Solo los del colaborador (las pestañas llevan el suyo todo el tiempo).
  const employeeNames = (names: string[] | undefined) =>
    names?.filter((name) => name.startsWith("employee-"));

  /** Elementos que aún llevan un nombre del colaborador (al terminar, ninguno). */
  const employeeNamesLeft = (page: Page) =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>("*")].filter((element) =>
          getComputedStyle(element).viewTransitionName.startsWith("employee-"),
        ).length,
    );

  /** Abre "Fuera de rango" y devuelve cuántas transiciones hubo hasta ahí. */
  const openOutOfRange = async (page: Page) => {
    await recordSharedNames(page);
    await mockOutOfRange(page);
    await openAnalysis(page, false);
    await page.getByRole("tab", { name: "Fuera de rango" }).click();
    await expect(page.getByText("E2E Ana").first()).toBeVisible();
    return (await sharedSnapshots(page)).length;
  };

  test("en la tabla viaja el nombre", async ({ page }) => {
    const errors = trackPageErrors(page);
    const start = await openOutOfRange(page);

    await page.getByRole("row", { name: "Ver detalle de E2E Ana" }).click();
    const dialog = page.getByRole("dialog", { name: /E2E Ana/ });
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () => employeeNames((await sharedSnapshots(page))[start]?.after))
      .toEqual(["employee-name"]);
    expect(employeeNames((await sharedSnapshots(page))[start].before)).toEqual(["employee-name"]);

    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => employeeNames((await sharedSnapshots(page))[start + 1]?.after))
      .toEqual(["employee-name"]);
    await expect.poll(() => employeeNamesLeft(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("con 'reducir movimiento' abre y cierra como antes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const start = await openOutOfRange(page);
    await page.getByRole("row", { name: "Ver detalle de E2E Ana" }).click();
    const dialog = page.getByRole("dialog", { name: /E2E Ana/ });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await sharedSnapshots(page)).toHaveLength(start);
  });

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("la tarjeta crece hasta ser el detalle y al cerrar vuelve a ella", async ({ page }) => {
      const start = await openOutOfRange(page);
      const both = ["employee-card", "employee-name"];

      await page.getByRole("button", { name: "Ver detalle de E2E Ana" }).click();
      const dialog = page.getByRole("dialog", { name: /E2E Ana/ });
      await expect(dialog).toBeVisible();
      await expect
        .poll(async () => employeeNames((await sharedSnapshots(page))[start]?.after))
        .toEqual(both);
      expect(employeeNames((await sharedSnapshots(page))[start].before)).toEqual(both);

      await dialog.getByRole("button", { name: "Cerrar" }).click();
      await expect(dialog).toHaveCount(0);
      await expect
        .poll(async () => employeeNames((await sharedSnapshots(page))[start + 1]?.after))
        .toEqual(both);
      expect(employeeNames((await sharedSnapshots(page))[start + 1].before)).toEqual(both);
      await expect.poll(() => employeeNamesLeft(page)).toBe(0);
    });
  });
});

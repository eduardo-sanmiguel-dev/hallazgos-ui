import type { Page } from "@playwright/test";

// Esqueletos a la medida (app/_shared/components/BoneSkeleton.tsx): qué
// pantallas se miden, en qué anchos y con qué datos. Lo usan la captura
// (`pnpm bones`, e2e/bones/capture.bones.ts) y las pruebas que comparan el
// esqueleto con la pantalla real, con los mismos datos.

// Anchos de ventana medidos: los cortes de MUI (sm 600, md 900, lg 1200,
// xl 1536) y anchos intermedios comunes. En cada ancho se usa la captura
// más cercana por debajo; el ancho de cada hueso va en % del contenedor y
// el alto en px.
export const BONE_BREAKPOINTS = [360, 600, 768, 900, 1200, 1536] as const;

// Debajo de este ancho se mide con pantalla táctil (celular y tablet): el
// tema agranda botones y campos con `pointer: coarse` (TOUCH_MEDIA).
export const BONE_TOUCH_BELOW = 900;

// Un campo de formulario es un solo hueso (su contorno): los de MUI y los
// de fecha de MUI X, que tienen su propia base.
export const BONE_FIELDS = ".MuiInputBase-root, .MuiPickersInputBase-root";

export const boneViewport = (width: number) => ({
  viewport: { width, height: 900 },
  hasTouch: width < BONE_TOUCH_BELOW,
  isMobile: width < BONE_TOUCH_BELOW,
});

export interface Plant {
  id: number;
  name: string;
}

// Planta de los conceptos evaluados (no se muestra).
const PLANT = { id: 1, name: "Planta E2E" };

const evaluation = (
  id: number,
  category: "SHE" | "CALIDAD",
  area: string,
  description: string,
  isCompliant: boolean,
  comments: string | null = null,
) => ({ id, category, area, description, isCompliant, comments, manufacturingPlant: PLANT });

// Recorrido típico: conceptos de las dos categorías, dos que no cumplen con
// comentario. Fechas fijas: el texto (y su alto) no cambia entre capturas.
export const GEMBA_WALK_DETAIL_ID = 9471;
export const gembaWalkDetailFixture = (plant: Plant) => ({
  id: GEMBA_WALK_DETAIL_ID,
  startedAt: "2026-12-01T15:05:00.000Z",
  performedAt: "2026-12-01T15:32:00.000Z",
  durationSeconds: 27 * 60,
  isActive: true,
  gembaWalkCalendar: {
    id: 9371,
    scheduledAt: "2026-12-01T15:00:00.000Z",
    isAdditional: false,
    isActive: true,
    gembaWalkZone: {
      id: 9171,
      nameZone: "Producción",
      nameLocation: "Línea 2",
      isActive: true,
      manufacturingPlant: plant,
    },
  },
  results: [
    evaluation(
      9271,
      "SHE",
      "EPP",
      "El personal usa lentes y guantes de seguridad",
      false,
      "Dos operadores sin lentes en la estación de corte",
    ),
    evaluation(
      9272,
      "SHE",
      "Orden y limpieza",
      "Pasillos libres de obstáculos y bien señalizados",
      true,
    ),
    evaluation(
      9273,
      "SHE",
      "Extintores",
      "Extintores visibles, accesibles y con carga vigente",
      true,
    ),
    evaluation(
      9274,
      "SHE",
      "Condiciones inseguras",
      "Sin derrames, cables sueltos ni guardas retiradas",
      true,
    ),
    evaluation(
      9275,
      "CALIDAD",
      "1'S - Clasificación",
      "Solo lo necesario en el área de trabajo",
      true,
    ),
    evaluation(
      9276,
      "CALIDAD",
      "2'S - Orden",
      "Cada cosa en su lugar e identificada",
      false,
      "Herramientas sin identificar en el carro de mantenimiento",
    ),
    evaluation(9277, "CALIDAD", "3'S - Limpieza", "Equipos y área de trabajo limpios", true),
    evaluation(
      9278,
      "CALIDAD",
      "Producto no conforme",
      "Producto no conforme separado e identificado",
      true,
    ),
  ],
  createdBy: { id: 1, name: "Observador E2E", email: "e2e@example.com" },
});

// Lo que recibe cada respuesta fija: la planta del usuario E2E (los
// selectores de planta la muestran y los que buscan por su nombre la
// encuentran, como en un registro real) y la petición, p. ej. para
// devolver el periodo que se pidió.
export interface BoneResponseContext {
  plant: Plant;
  url: URL;
}

interface BoneRoute {
  // Ruta del API sin /api/v1 (sin parámetros).
  apiPath: string;
  response: (context: BoneResponseContext) => unknown;
}

export interface BoneTarget extends BoneRoute {
  // `name` de BoneSkeleton y del archivo `<name>.bones.json`.
  name: string;
  path: string;
  file: string;
  // `apiPath`/`response`: la lectura que decide el esqueleto (las pruebas la
  // detienen para verlo). `extraRoutes`: otras lecturas de la pantalla
  // medida, con datos fijos y sin detener.
  extraRoutes?: BoneRoute[];
  // Lo que hace el usuario antes de que se pida el registro (p. ej. elegir
  // la planta).
  prepare?: (page: Page) => Promise<unknown>;
  // Nombre del estado de carga (BoneSkeleton `label`); "Cargando…" si no.
  loadingLabel?: string;
  // La pantalla terminó de cargar (datos y catálogos).
  ready: (page: Page) => Promise<unknown>;
}

// Primera planta de la sesión (la guarda la app al restaurarla).
const sessionPlant = (page: Page) =>
  page.evaluate(
    () =>
      (JSON.parse(sessionStorage.getItem("user-session") || "{}").state?.manufacturingPlants ??
        [])[0] as Plant | undefined,
  );

const routeFixed = (page: Page, { apiPath, response }: BoneRoute, held?: Promise<void>) =>
  page.route(
    (url) =>
      url.pathname.includes("/api/v1/") && url.pathname.replace(/^.*\/api\/v1/, "") === apiPath,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const plant = await sessionPlant(page);
      if (!plant) throw new Error("La sesión E2E no tiene plantas.");
      await held;
      await route.fulfill({ json: response({ plant, url: new URL(route.request().url()) }) });
    },
  );

// Responde las lecturas de la pantalla; la principal, con `held`, hasta que
// se resuelva (para ver el esqueleto mientras tanto).
export const routeBoneTarget = async (page: Page, target: BoneTarget, held?: Promise<void>) => {
  for (const extra of target.extraRoutes ?? []) await routeFixed(page, extra);
  await routeFixed(page, target, held);
};

// Formulario de edición (FormContainer con `bones`): `/<feature>/form?id=`.
// Listo cuando ya muestra sus campos; `ready` agrega lo que carga aparte.
const editForm = (
  feature: string,
  id: number,
  apiPath: string,
  response: (context: BoneResponseContext) => Record<string, unknown>,
  ready?: (page: Page) => Promise<unknown>,
): BoneTarget => {
  const name = `${feature.replace(/\//g, "-")}-form`;
  return {
    name,
    path: `/${feature}/form?id=${id}`,
    file: `app/features/${feature}/form/${name}.bones.json`,
    apiPath: `${apiPath}/${id}`,
    response: (context) => ({ id, isActive: true, ...response(context) }),
    ready: async (page) => {
      await page.locator(`[data-boneyard="${name}"] .MuiInputBase-root`).first().waitFor();
      await ready?.(page);
    },
  };
};

// Registros en edición: lo que lee cada formulario al cargar, con textos de
// largo típico. Los selectores con ids que no existan quedan vacíos: su alto
// no cambia.
const EDIT_FORMS: BoneTarget[] = [
  editForm(
    "areas",
    9601,
    "/areas",
    ({ plant }) => ({
      name: "Pintura",
      manufacturingPlant: plant,
      coordinateX: null,
      coordinateY: null,
      zoomLevel: null,
    }),
    // El plano de la planta: su alto depende de la imagen.
    (page) =>
      page.waitForFunction(() =>
        [...document.querySelectorAll("[data-boneyard] img")].every(
          (img) => (img as HTMLImageElement).complete,
        ),
      ),
  ),
  editForm("emergency-teams", 9602, "/emergency-teams", ({ plant }) => ({
    manufacturingPlant: plant,
    location: "Almacén de materia prima, pasillo 3",
    extinguisherNumber: 12,
    typeOfExtinguisher: "PQS",
    capacity: 6,
  })),
  editForm("employees", 9603, "/employees", ({ plant }) => ({
    code: 10452,
    name: "María Fernanda López Ruiz",
    birthdate: "1990-05-14",
    dateOfAdmission: "2018-03-01",
    area: null,
    position: null,
    gender: null,
    manufacturingPlants: [plant],
  })),
  editForm("equipments", 9604, "/equipments", ({ plant }) => ({
    name: "Lentes de seguridad claros",
    deliveryFrequency: 90,
    manufacturingPlant: plant,
    costHistory: [{ id: 1, price: 85.5 }],
  })),
  editForm("gemba-walk/evaluations", 9605, "/gemba-walk/evaluations", ({ plant }) => ({
    manufacturingPlant: plant,
    category: "SHE",
    area: "EPP",
    description: "El personal usa lentes y guantes de seguridad",
  })),
  editForm("gemba-walk/observers", 9606, "/gemba-walk/observers", ({ plant }) => ({
    manufacturingPlant: plant,
    gembaWalkZone: { id: 9171, nameZone: "Producción", nameLocation: "Línea 2" },
    user: { id: 1, name: "Observador E2E", email: "e2e@example.com" },
  })),
  editForm("gemba-walk/zones", 9607, "/gemba-walk/zones", ({ plant }) => ({
    manufacturingPlant: plant,
    nameZone: "Producción",
    nameLocation: "Línea 2",
  })),
  editForm("main-types", 9608, "/main-types", () => ({
    name: "Condición insegura",
    requiresEvidence: true,
  })),
  editForm("manufacturing-plants", 9609, "/manufacturing-plants", () => ({
    name: "Planta Querétaro",
    link: "https://maps.google.com/?q=20.5888,-100.3899",
    lat: 20.5888,
    lng: -100.3899,
  })),
  editForm("processes", 9610, "/processes", ({ plant }) => ({
    name: "Ensamble final",
    manufacturingPlant: plant,
  })),
  editForm("secondary-types", 9611, "/secondary-types", () => ({
    name: "Piso resbaloso",
    mainType: { id: 1, name: "Condición insegura" },
    typeResponsible: "Mantenimiento",
  })),
  // Supervisor: el rol con más campos (zonas y procesos).
  editForm("users", 9612, "/users", ({ plant }) => ({
    name: "Juan Carlos Pérez Gómez",
    email: "juan.perez@example.com",
    role: "Supervisor",
    manufacturingPlants: [plant],
    zones: [{ id: 1, name: "Almacén", manufacturingPlant: plant }],
    processes: [{ id: 1, name: "Ensamble final", manufacturingPlant: plant }],
    plantNotifications: true,
  })),
  editForm("zones", 9613, "/zones", ({ plant }) => ({
    name: "Almacén de producto terminado",
    manufacturingPlant: plant,
    area: null,
  })),
];

// "dd/mm/aaaa" de los filtros a "aaaa-mm-dd" del API, y días antes.
const isoOf = (ddmmyyyy: string) => ddmmyyyy.split("/").reverse().join("-");
const daysBefore = (iso: string, days: number) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

// Dashboard: resumen del periodo pedido (con su comparación, para que los
// indicadores muestren la variación) y hallazgos por zona.
const dashboardSummary = ({ url }: BoneResponseContext) => {
  const startDate = url.searchParams.get("startDate") ?? "";
  const endDate = url.searchParams.get("endDate") ?? "";
  const desde = isoOf(startDate);
  const hasta = isoOf(endDate);
  const days = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
  return {
    total: 148,
    startDate,
    endDate,
    seriesData: [
      { name: "Abierto", y: 32 },
      { name: "En progreso", y: 21 },
      { name: "Cerrado", y: 89 },
      { name: "Cancelado", y: 6 },
    ],
    periodo: {
      actual: { desde, hasta },
      anterior: { desde: daysBefore(desde, days), hasta: daysBefore(desde, 1) },
    },
    anterior: {
      total: 131,
      seriesData: [
        { name: "Abierto", y: 35 },
        { name: "En progreso", y: 18 },
        { name: "Cerrado", y: 72 },
        { name: "Cancelado", y: 6 },
      ],
    },
  };
};

const dashboardAreas = ({ url }: BoneResponseContext) => ({
  total: 148,
  startDate: url.searchParams.get("startDate") ?? "",
  endDate: url.searchParams.get("endDate") ?? "",
  seriesData: [
    ["Producción", 41],
    ["Almacén", 29],
    ["Mantenimiento", 24],
    ["Calidad", 19],
    ["Embarques", 16],
    ["Oficinas", 11],
    ["Sin zona", 8],
  ].map(([name, y], index) => ({ name, y, ids: name === "Sin zona" ? [] : [9700 + index] })),
});

// Análisis EPP: la planta con precios y frecuencias (todas las pestañas e
// indicadores) y un mes de gasto contra el anterior.
const EPP_EQUIPMENTS = [
  "Lentes de seguridad claros",
  "Guantes de nitrilo",
  "Tapones auditivos",
  "Botas dieléctricas",
  "Casco de seguridad",
  "Chaleco reflejante",
  "Mascarilla N95",
  "Careta de soldador",
];
const biEppFixture = () => ({
  hasPrices: true,
  tracksDeliveryFrequency: true,
  kpis: {
    periodo: {
      actual: { desde: "2026-11-01", hasta: "2026-11-30" },
      anterior: { desde: "2026-10-01", hasta: "2026-10-31" },
    },
    actual: {
      gasto: 48250,
      unidades: 412,
      entregas: 268,
      fueraDeRango: 31,
      empleados: 154,
      primeraVez: 12,
    },
    anterior: {
      gasto: 42600,
      unidades: 377,
      entregas: 241,
      fueraDeRango: 36,
      empleados: 149,
      primeraVez: 9,
    },
    promedioGlobal: 298,
  },
  chart1: EPP_EQUIPMENTS.map((equipment_name, index) => ({
    equipment_name,
    gasto_mes_actual: String(9800 - index * 1100),
    unidades_mes_actual: String(90 - index * 9),
    gasto_mes_anterior: String(8900 - index * 1000),
    unidades_mes_anterior: String(84 - index * 8),
  })),
  chart3: [
    {
      mes_label: "Oct 2026",
      mes: "2026-10-01",
      total_entregas: "241",
      fuera_de_rango: "36",
      en_rango: "205",
      pct_fuera_de_rango: "14.9",
    },
    {
      mes_label: "Nov 2026",
      mes: "2026-11-01",
      total_entregas: "268",
      fuera_de_rango: "31",
      en_rango: "237",
      pct_fuera_de_rango: "11.6",
    },
  ],
  chart4: EPP_EQUIPMENTS.map((equipment_name, index) => ({
    equipment_name,
    unidades_mes_actual: String(90 - index * 9),
    unidades_mes_anterior: String(84 - index * 8),
    empleados_mes_actual: String(70 - index * 7),
    empleados_mes_anterior: String(66 - index * 6),
  })),
  chart8: [
    {
      mes_label: "Oct 2026",
      mes_date: "2026-10-01",
      empleados_con_entrega: "149",
      gasto_total: "42600",
      gasto_promedio_por_empleado: "285.9",
      unidades_total: "377",
    },
    {
      mes_label: "Nov 2026",
      mes_date: "2026-11-01",
      empleados_con_entrega: "154",
      gasto_total: "48250",
      gasto_promedio_por_empleado: "313.3",
      unidades_total: "412",
    },
  ],
  chart9: EPP_EQUIPMENTS.map((equipment_name, index) => ({
    equipment_name,
    gasto_total: String(9800 - index * 1100),
    unidades_total: String(90 - index * 9),
    pct_del_total: ((100 * (9800 - index * 1100)) / 48250).toFixed(1),
  })),
});

// Todas las gráficas de Highcharts dibujadas (cada una es un hueso).
const chartsDrawn = (page: Page, name: string) =>
  page.waitForFunction((name) => {
    const root = document.querySelector(`[data-boneyard="${name}"]`);
    const charts = root?.querySelectorAll(".highcharts-container") ?? [];
    return charts.length > 0 && [...charts].every((chart) => chart.querySelector("svg"));
  }, name);

export const BONE_TARGETS: BoneTarget[] = [
  {
    name: "gemba-walk-detail",
    path: `/gemba-walk/view?id=${GEMBA_WALK_DETAIL_ID}`,
    file: "app/features/gemba-walk/view/gemba-walk-detail.bones.json",
    apiPath: `/gemba-walk/walks/${GEMBA_WALK_DETAIL_ID}`,
    response: ({ plant }) => gembaWalkDetailFixture(plant),
    ready: (page) =>
      page.getByRole("heading", { level: 2, name: "Producción - Línea 2" }).waitFor(),
  },
  {
    // Lo que aparece al llegar el resumen: indicadores y las dos primeras
    // gráficas (estatus y zonas).
    name: "dashboard-summary",
    path: "/dashboard",
    file: "app/features/dashboard/dashboard-summary.bones.json",
    apiPath: "/dashboard/status-by-filters",
    response: dashboardSummary,
    loadingLabel: "Cargando gráficas",
    extraRoutes: [{ apiPath: "/dashboard/areas-by-filters", response: dashboardAreas }],
    // Con varias plantas, el dashboard pide elegir una.
    prepare: async (page) => {
      const { pickOption, sessionPlants } = await import("./ui");
      const [plant] = await sessionPlants(page);
      await pickOption(page, "Planta", plant.name);
    },
    ready: async (page) => {
      await page.getByRole("region", { name: "Indicadores del periodo" }).waitFor();
      await chartsDrawn(page, "dashboard-summary");
    },
  },
  {
    // Indicadores, pestañas y las gráficas de la primera ("Gasto").
    name: "bi-epp",
    path: "/business-intelligence/epp",
    file: "app/features/business-intelligence/epp/bi-epp.bones.json",
    apiPath: "/dashboard/business-intelligence/epp",
    response: biEppFixture,
    loadingLabel: "Cargando análisis",
    ready: async (page) => {
      await page.getByRole("tab", { name: "Entregas" }).waitFor();
      await chartsDrawn(page, "bi-epp");
    },
  },
  ...EDIT_FORMS,
];

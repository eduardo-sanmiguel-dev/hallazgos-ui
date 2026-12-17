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

// También un solo hueso: chips y lo que hace de botón sin ser <button>
// (acciones de fila, títulos de columna que ordenan).
export const BONE_PIECES = '.MuiChip-root, [role="button"]:not(button)';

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
  // Solo estas peticiones (p. ej. la lista, no los selectores que leen la
  // misma ruta); las demás van al API.
  when?: (url: URL) => boolean;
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
  // Lo medido va dentro de algo que se desplaza de lado (p. ej. una fila
  // expandida de tabla) y puede ser más ancho que la ventana.
  scrollsSideways?: boolean;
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

const routeFixed = (page: Page, { apiPath, when, response }: BoneRoute, held?: Promise<void>) =>
  page.route(
    (url) =>
      url.pathname.includes("/api/v1/") &&
      url.pathname.replace(/^.*\/api\/v1/, "") === apiPath &&
      (!when || when(url)),
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const plant = await sessionPlant(page);
      if (!plant) throw new Error("La sesión E2E no tiene plantas.");
      await held;
      await route.fulfill({ json: response({ plant, url: new URL(route.request().url()) }) });
    },
  );

// "Ahora" del navegador en la captura y en la prueba. Algunas pantallas
// cambian según la fecha (el calendario de Gemba Walk muestra "Evento
// pasado" en lugar de sus acciones): con el reloj real, una fila de los
// datos fijos pasaba a ser del pasado y el esqueleto dejaba de coincidir
// sin que nada cambiara. Es el día de la captura vigente. El reloj arranca
// ahí y corre normal: congelado (setFixedTime), los debounce que miden el
// tiempo con Date.now nunca se cumplían.
export const BONE_NOW = "2026-12-08T18:00:00.000Z";

// Responde las lecturas de la pantalla; la principal, con `held`, hasta que
// se resuelva (para ver el esqueleto mientras tanto).
export const routeBoneTarget = async (page: Page, target: BoneTarget, held?: Promise<void>) => {
  await page.clock.install({ time: BONE_NOW });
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

// Lista con filtros (`/<feature>`, BoneSkeleton sobre la tabla): la
// primera página, completa y de un total de varias. Cada fila con los
// campos de auditoría que muestran las tablas; `row` pone los propios.
const LIST_COUNT = 137;
const LIST_ROWS = 10;
const AUDIT_USERS = [
  { id: 1, name: "Usuario pruebas e2e", email: "e2e@example.com" },
  { id: 2, name: "María Fernanda López", email: "maria.lopez@example.com" },
];
const auditFields = (index: number) => ({
  isActive: true,
  createdBy: AUDIT_USERS[index % 2],
  updatedBy: AUDIT_USERS[(index + 1) % 2],
  createdAt: `2026-10-${String(10 + index).padStart(2, "0")}T15:${String(10 + index * 3).padStart(2, "0")}:00.000Z`,
  updatedAt: `2026-11-${String(10 + index).padStart(2, "0")}T17:${String(5 + index * 4).padStart(2, "0")}:00.000Z`,
});

const listPage = (
  feature: string,
  apiPath: string,
  row: (index: number, context: BoneResponseContext) => Record<string, unknown>,
): BoneTarget => {
  const name = `${feature.replace(/\//g, "-")}-list`;
  return {
    name,
    path: `/${feature}`,
    file: `app/features/${feature}/${name}.bones.json`,
    apiPath,
    when: (url) => url.searchParams.has("page"),
    response: (context) => ({
      data: Array.from({ length: LIST_ROWS }, (_, index) => ({
        id: 9700 + index,
        ...auditFields(index),
        ...row(index, context),
      })),
      count: LIST_COUNT,
    }),
    ready: (page) =>
      page
        .locator(`[data-boneyard="${name}"] :is(tbody tr, li)`)
        .nth(LIST_ROWS - 1)
        .waitFor(),
  };
};

// Textos de largo variado (de una palabra a dos renglones), como en planta.
const pick = <T>(list: readonly T[], index: number) => list[index % list.length];
const ZONE_NAMES = [
  "Almacén de producto terminado",
  "Línea 2",
  "Comedor",
  "Taller de mantenimiento",
  "Andén de embarques",
  "Laboratorio de calidad",
  "Oficinas administrativas",
  "Patio de maniobras",
  "Cuarto de compresores",
  "Pintura",
];
const AREA_NAMES = ["Producción", "Almacén", "Mantenimiento", "Calidad", "Embarques"];
const PEOPLE = [
  "Juan Carlos Pérez Gómez",
  "Ana López",
  "María Fernanda Ruiz Hernández",
  "Luis Martínez",
  "Sofía Ramírez Castillo",
];
const EVALUATIONS = [
  ["EPP", "El personal usa lentes y guantes de seguridad"],
  ["Orden y limpieza", "Pasillos libres de obstáculos y bien señalizados"],
  ["Extintores", "Extintores visibles, accesibles y con carga vigente"],
  ["1'S - Clasificación", "Solo lo necesario en el área de trabajo"],
  ["Producto no conforme", "Producto no conforme separado e identificado"],
] as const;
const day = (month: number, index: number, hour = 15) =>
  `2026-${String(month).padStart(2, "0")}-${String(3 + index * 2).padStart(2, "0")}T${hour}:${String(5 + index * 5).padStart(2, "0")}:00.000Z`;
const gembaZone = (index: number, plant: Plant) => ({
  id: 9171 + index,
  nameZone: pick(AREA_NAMES, index),
  nameLocation: pick(ZONE_NAMES, index + 3),
  manufacturingPlant: plant,
});

// Se pide al elegir la planta (con varias) y "Ver todas las entregas".
const EPP_LIST: BoneTarget = {
  ...listPage("epp", "/epps", (index) => ({
    code: 10452 + index * 37,
    name: pick(PEOPLE, index),
    position: {
      id: 1,
      name: pick(["Operador", "Supervisor de turno", "Técnico de mantenimiento"], index),
    },
    area: { id: 1, name: pick(AREA_NAMES, index) },
  })),
  prepare: async (page) => {
    const { pickOption, sessionPlants } = await import("./ui");
    const plants = await sessionPlants(page);
    if (plants.length > 1) await pickOption(page, "Planta", plants[0].name);
    await page.getByRole("button", { name: "Ver todas las entregas" }).click();
  },
};

const LISTS: BoneTarget[] = [
  listPage("areas", "/areas", (index, { plant }) => ({
    name: pick(AREA_NAMES, index) + (index > 4 ? " norte" : ""),
    manufacturingPlant: plant,
  })),
  listPage("ciael", "/ciaels", (index, { plant }) => ({
    manufacturingPlant: plant,
    typeOfEvent: { id: 1, name: pick(["Incidente", "Accidente", "Enfermedad laboral"], index) },
    employee: { id: 9800 + index, name: pick(PEOPLE, index) },
    eventDate: day(11, index),
    cieDiagnosis: {
      id: 1,
      name: pick(["Contusión de mano", "Esguince de tobillo", "Herida en dedo de la mano"], index),
    },
    zone: {
      id: 9500 + index,
      name: pick(ZONE_NAMES, index),
      area: { id: 1, name: pick(AREA_NAMES, index) },
    },
  })),
  listPage("emergency-teams", "/emergency-teams", (index, { plant }) => ({
    manufacturingPlant: plant,
    location: pick(
      ["Almacén de materia prima, pasillo 3", "Comedor", "Línea 2, columna B4"],
      index,
    ),
    extinguisherNumber: 12 + index,
    typeOfExtinguisher: pick(["PQS", "CO2", "Agua"], index),
    capacity: pick([6, 4.5, 9], index),
  })),
  listPage("employees", "/employees", (index, { plant }) => ({
    code: 10452 + index * 37,
    name: pick(PEOPLE, index),
    dateOfAdmission: `20${String(12 + index).padStart(2, "0")}-03-01`,
    birthdate: `19${80 + index}-05-14`,
    area: { id: 1, name: pick(AREA_NAMES, index) },
    position: {
      id: 1,
      name: pick(["Operador", "Supervisor de turno", "Técnico de mantenimiento"], index),
    },
    gender: { id: 1, name: pick(["Femenino", "Masculino"], index) },
    manufacturingPlants: [plant],
  })),
  listPage("equipments", "/equipments", (index, { plant }) => ({
    name: pick(
      [
        "Lentes de seguridad claros",
        "Guantes de nitrilo",
        "Botas dieléctricas con casquillo",
        "Casco",
      ],
      index,
    ),
    manufacturingPlant: plant,
    deliveryFrequency: pick([90, 30, 180, 365], index),
    costHistory: [{ id: 1, price: pick([85.5, 42, 1250, 310], index) }],
  })),
  EPP_LIST,
  listPage("extinguisher-inspection", "/extinguisher-inspections", (index, { plant }) => ({
    manufacturingPlant: plant,
    inspectionDate: day(11, index),
    responsible: { id: 1, name: pick(PEOPLE, index) },
    evaluationsCount: 12 + index,
  })),
  listPage("gemba-walk/calendar", "/gemba-walk/calendar", (index, { plant }) => ({
    gembaWalkZone: gembaZone(index, plant),
    scheduledAt: day(12, index),
    isAdditional: index % 4 === 1,
  })),
  listPage("gemba-walk/evaluations", "/gemba-walk/evaluations", (index, { plant }) => ({
    manufacturingPlant: plant,
    category: pick(["SHE", "CALIDAD"], index),
    area: pick(EVALUATIONS, index)[0],
    description: pick(EVALUATIONS, index)[1],
  })),
  listPage("gemba-walk/observers", "/gemba-walk/observers", (index, { plant }) => ({
    manufacturingPlant: plant,
    gembaWalkZone: gembaZone(index, plant),
    user: { id: 1, name: pick(PEOPLE, index), email: `observador${index + 1}@example.com` },
  })),
  listPage("gemba-walk", "/gemba-walk/walks", (index, { plant }) => ({
    gembaWalkCalendar: {
      id: 9371 + index,
      scheduledAt: day(11, index),
      isAdditional: index % 4 === 1,
      isActive: true,
      gembaWalkZone: gembaZone(index, plant),
    },
    startedAt: day(11, index, 16),
    performedAt: day(11, index, 16),
    durationSeconds: (18 + index * 3) * 60,
    results: Array.from({ length: 8 }, (_, result) => ({
      id: result,
      isCompliant: result > index % 3,
    })),
  })),
  listPage("gemba-walk/zones", "/gemba-walk/zones", (index, { plant }) => ({
    manufacturingPlant: plant,
    nameZone: pick(AREA_NAMES, index),
    nameLocation: pick(ZONE_NAMES, index + 3),
  })),
  listPage("hallazgos", "/evidences", (index, { plant }) => {
    const status = pick(["Abierto", "En progreso", "Cerrado", "Abierto", "Cancelado"], index);
    return {
      status,
      priorityDays: pick([3, 7, 15], index),
      startProcessDate: status === "Abierto" ? null : day(11, index, 18),
      solutionDate: status === "Cerrado" ? day(11, index, 20) : null,
      imgEvidence: "",
      imgProcess: "",
      imgSolution: "",
      manufacturingPlant: plant,
      user: { name: pick(PEOPLE, index) },
      mainType: { name: pick(["Condición insegura", "Acto inseguro", "Medio ambiente"], index) },
      secondaryType: {
        name: pick(["Piso resbaloso", "Cables expuestos", "Falta de guarda en máquina"], index),
      },
      supervisors: [{ id: 1, name: pick(PEOPLE, index + 1) }],
      responsibles: [{ id: 2, name: pick(PEOPLE, index + 2) }],
      comments: [],
      zone: { name: pick(ZONE_NAMES, index), area: { name: pick(AREA_NAMES, index) } },
      process:
        index % 3 === 2 ? null : { name: pick(["Ensamble final", "Pintura", "Empaque"], index) },
    };
  }),
  listPage("hds", "/safety-data-files", (index) => ({
    name: pick(
      [
        "Thinner estándar.pdf",
        "Aceite hidráulico ISO VG 68.pdf",
        "Gas LP.pdf",
        "Pintura epóxica gris claro, componente A.pdf",
      ],
      index,
    ),
  })),
  listPage("ics", "/ics", (index, { plant }) => ({
    manufacturingPlant: plant,
    ruleOfLife: {
      id: 1,
      name: pick(["Trabajo en alturas", "Bloqueo y etiquetado", "Uso de EPP"], index),
    },
    standardOfBehavior: {
      id: 1,
      name: pick(["Usa arnés y línea de vida", "Bloquea antes de intervenir", "Usa lentes"], index),
    },
    areaOfBehavior: { id: 1, name: pick(AREA_NAMES, index) },
    totalPeople: 20 + index,
    totalCorrectPeople: 17 + (index % 3),
    totalIncorrectPeople: 3 + index - (index % 3),
    icsPercentage: 85 - index,
  })),
  listPage("main-types", "/main-types", (index) => ({
    name: pick(["Condición insegura", "Acto inseguro", "Medio ambiente", "Calidad"], index),
  })),
  listPage("manufacturing-plants", "/manufacturing-plants", (index) => ({
    name: pick(["Planta Querétaro", "Tepotzotlán", "Planta Bogotá", "Monterrey"], index),
    link: "https://maps.google.com/?q=20.5888,-100.3899",
    lat: 20.5888,
    lng: -100.3899,
  })),
  listPage("processes", "/processes", (index, { plant }) => ({
    name: pick(["Ensamble final", "Pintura", "Inyección de plástico", "Empaque"], index),
    manufacturingPlant: plant,
  })),
  listPage("secondary-types", "/secondary-types", (index) => ({
    name: pick(
      ["Piso resbaloso", "Cables expuestos", "Falta de guarda en máquina", "Ruido"],
      index,
    ),
    mainType: { id: 1, name: pick(["Condición insegura", "Acto inseguro"], index) },
    typeResponsible: pick(["Mantenimiento", "Seguridad", "Producción"], index),
  })),
  listPage("users", "/users", (index, { plant }) => ({
    name: pick(PEOPLE, index),
    email: `usuario${index + 1}@example.com`,
    role: pick(["Administrador", "Supervisor", "Usuario"], index),
    manufacturingPlants: [plant],
  })),
  listPage("zones", "/zones", (index, { plant }) => ({
    name: ZONE_NAMES[index],
    manufacturingPlant: plant,
    area: index % 4 === 3 ? null : { id: 9500 + index, name: AREA_NAMES[index % 5] },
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

// Detalles que se piden al abrirlos (diálogo o fila desplegable): la
// pantalla con sus datos fijos y lo que hace el usuario para abrirlos.

// Firma de una entrega (data URL, como las guarda la API): 1 px transparente.
const SIGNATURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const EPP_HISTORY_ROWS = 4;

// Fuera de rango del periodo y el detalle del primer colaborador del ranking.
const OUT_OF_RANGE_EMPLOYEE = { id: 9801, name: PEOPLE[0] };
const biEppOutOfRange = () => ({
  periodo: { desde: "2026-11-01", hasta: "2026-11-30" },
  byEquipment: EPP_EQUIPMENTS.slice(0, 4).map((equipmentName, index) => ({
    equipmentId: 9600 + index,
    equipmentName,
    deliveries: 30 - index * 5,
    outOfRange: 9 - index * 2,
    employees: 6 - index,
    averageDaysEarly: 12 + index * 6,
  })),
  byEmployeeEquipment: PEOPLE.flatMap((name, person) =>
    EPP_EQUIPMENTS.slice(0, 2).map((equipmentName, index) => ({
      employeeId: OUT_OF_RANGE_EMPLOYEE.id + person,
      name,
      code: String(10452 + person * 37),
      area: pick(AREA_NAMES, person),
      position: "Operador",
      equipmentId: 9600 + index,
      equipmentName,
      deliveries: 4,
      outOfRange: Math.max(1, 3 - index - (person % 2)),
      averageDaysEarly: 10 + person * 4,
      lastDelivery: "2026-11-20",
    })),
  ),
});
const biEppEmployee = () => ({
  periodo: { desde: "2026-11-01", hasta: "2026-11-30" },
  employee: {
    ...OUT_OF_RANGE_EMPLOYEE,
    code: "10452",
    area: AREA_NAMES[0],
    position: "Operador",
  },
  deliveries: Array.from({ length: 6 }, (_, index) => ({
    id: 9950 + index,
    date: `2026-11-${String(26 - index * 4).padStart(2, "0")}`,
    equipmentName: pick(EPP_EQUIPMENTS.slice(0, 3), index),
    quantity: 1 + (index % 2),
    frequencyDays: pick([30, 90, 15], index),
    previousDelivery: index === 5 ? null : `2026-10-${String(20 - index * 3).padStart(2, "0")}`,
    outOfRange: index % 3 !== 2,
    daysEarly: index % 3 !== 2 ? 8 + index * 5 : null,
    registeredBy: pick(PEOPLE, index + 1),
  })),
});

const DETAILS: BoneTarget[] = [
  {
    // Historial de entregas del primer colaborador (fila o tarjeta desplegada).
    name: "epp-history",
    path: "/epp",
    // El historial va en una fila de la tabla de EPP: en tableta se desplaza.
    scrollsSideways: true,
    file: "app/features/epp/epp-history.bones.json",
    apiPath: "/epps/employees/9700/history",
    response: () =>
      Array.from({ length: EPP_HISTORY_ROWS }, (_, index) => ({
        id: 9900 + index,
        deliveryDate: `2026-11-${String(24 - index * 6).padStart(2, "0")}`,
        observations: pick(
          ["", "Cambio por desgaste", "Entrega por ingreso de personal nuevo al área de pintura"],
          index,
        ),
        equipment: { id: index + 1, name: pick(EPP_EQUIPMENTS, index) },
        signature: SIGNATURE,
        createBy: { id: 2, name: pick(PEOPLE, index + 1) },
      })),
    extraRoutes: [EPP_LIST],
    prepare: async (page) => {
      await EPP_LIST.prepare!(page);
      await page
        .getByRole("button", { name: /^Ver historial/ })
        .first()
        .click();
    },
    loadingLabel: "Cargando historial…",
    ready: (page) =>
      page
        .locator(`[data-boneyard="epp-history"] :is(tbody tr, li)`)
        .nth(EPP_HISTORY_ROWS - 1)
        .waitFor(),
  },
  {
    // Detalle de un colaborador en "Fuera de rango" del análisis EPP.
    name: "bi-epp-employee",
    path: "/business-intelligence/epp",
    file: "app/features/business-intelligence/epp/bi-epp-employee.bones.json",
    apiPath: `/dashboard/business-intelligence/epp/employees/${OUT_OF_RANGE_EMPLOYEE.id}`,
    response: biEppEmployee,
    extraRoutes: [
      { apiPath: "/dashboard/business-intelligence/epp", response: biEppFixture },
      { apiPath: "/dashboard/business-intelligence/epp/out-of-range", response: biEppOutOfRange },
    ],
    prepare: async (page) => {
      await page.getByRole("tab", { name: "Fuera de rango" }).click();
      await page.getByLabel(`Ver detalle de ${OUT_OF_RANGE_EMPLOYEE.name}`).first().click();
    },
    loadingLabel: "Cargando detalle",
    ready: async (page) => {
      await chartsDrawn(page, "bi-epp-employee");
      await page.locator(`[data-boneyard="bi-epp-employee"] :is(tbody tr, li)`).nth(5).waitFor();
    },
  },
];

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
      // Hasta que sale la consulta (detenida), el subtítulo es solo el
      // periodo (un renglón); mientras se consulta, "… comparado con ▭",
      // dos en celular como al final. Con la máquina lenta el esqueleto se
      // medía antes y el contenido quedaba 20 px más abajo.
      const requested = page.waitForRequest((request) =>
        new URL(request.url()).pathname.endsWith("/api/v1/dashboard/status-by-filters"),
      );
      await pickOption(page, "Planta", plant.name);
      await requested;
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
  ...LISTS,
  ...DETAILS,
];

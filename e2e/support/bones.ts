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

export interface BoneTarget {
  // `name` de BoneSkeleton y del archivo `<name>.bones.json`.
  name: string;
  path: string;
  file: string;
  // Lectura del registro (ruta del API sin /api/v1) y su respuesta fija, con
  // la planta del usuario E2E: los selectores de planta la muestran (y los
  // que buscan por su nombre la encuentran), como en un registro real.
  apiPath: string;
  response: (plant: Plant) => unknown;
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

// Responde la lectura del registro; con `held`, hasta que se resuelva (para
// ver el esqueleto mientras tanto).
export const routeBoneTarget = (page: Page, target: BoneTarget, held?: Promise<void>) =>
  page.route(
    (url) =>
      url.pathname.includes("/api/v1/") &&
      url.pathname.replace(/^.*\/api\/v1/, "") === target.apiPath,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const plant = await sessionPlant(page);
      if (!plant) throw new Error("La sesión E2E no tiene plantas.");
      await held;
      await route.fulfill({ json: target.response(plant) });
    },
  );

// Formulario de edición (FormContainer con `bones`): `/<feature>/form?id=`.
// Listo cuando ya muestra sus campos; `ready` agrega lo que carga aparte.
const editForm = (
  feature: string,
  id: number,
  apiPath: string,
  response: (plant: Plant) => Record<string, unknown>,
  ready?: (page: Page) => Promise<unknown>,
): BoneTarget => {
  const name = `${feature.replace(/\//g, "-")}-form`;
  return {
    name,
    path: `/${feature}/form?id=${id}`,
    file: `app/features/${feature}/form/${name}.bones.json`,
    apiPath: `${apiPath}/${id}`,
    response: (plant) => ({ id, isActive: true, ...response(plant) }),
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
    (plant) => ({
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
  editForm("emergency-teams", 9602, "/emergency-teams", (plant) => ({
    manufacturingPlant: plant,
    location: "Almacén de materia prima, pasillo 3",
    extinguisherNumber: 12,
    typeOfExtinguisher: "PQS",
    capacity: 6,
  })),
  editForm("employees", 9603, "/employees", (plant) => ({
    code: 10452,
    name: "María Fernanda López Ruiz",
    birthdate: "1990-05-14",
    dateOfAdmission: "2018-03-01",
    area: null,
    position: null,
    gender: null,
    manufacturingPlants: [plant],
  })),
  editForm("equipments", 9604, "/equipments", (plant) => ({
    name: "Lentes de seguridad claros",
    deliveryFrequency: 90,
    manufacturingPlant: plant,
    costHistory: [{ id: 1, price: 85.5 }],
  })),
  editForm("gemba-walk/evaluations", 9605, "/gemba-walk/evaluations", (plant) => ({
    manufacturingPlant: plant,
    category: "SHE",
    area: "EPP",
    description: "El personal usa lentes y guantes de seguridad",
  })),
  editForm("gemba-walk/observers", 9606, "/gemba-walk/observers", (plant) => ({
    manufacturingPlant: plant,
    gembaWalkZone: { id: 9171, nameZone: "Producción", nameLocation: "Línea 2" },
    user: { id: 1, name: "Observador E2E", email: "e2e@example.com" },
  })),
  editForm("gemba-walk/zones", 9607, "/gemba-walk/zones", (plant) => ({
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
  editForm("processes", 9610, "/processes", (plant) => ({
    name: "Ensamble final",
    manufacturingPlant: plant,
  })),
  editForm("secondary-types", 9611, "/secondary-types", () => ({
    name: "Piso resbaloso",
    mainType: { id: 1, name: "Condición insegura" },
    typeResponsible: "Mantenimiento",
  })),
  // Supervisor: el rol con más campos (zonas y procesos).
  editForm("users", 9612, "/users", (plant) => ({
    name: "Juan Carlos Pérez Gómez",
    email: "juan.perez@example.com",
    role: "Supervisor",
    manufacturingPlants: [plant],
    zones: [{ id: 1, name: "Almacén", manufacturingPlant: plant }],
    processes: [{ id: 1, name: "Ensamble final", manufacturingPlant: plant }],
    plantNotifications: true,
  })),
  editForm("zones", 9613, "/zones", (plant) => ({
    name: "Almacén de producto terminado",
    manufacturingPlant: plant,
    area: null,
  })),
];

export const BONE_TARGETS: BoneTarget[] = [
  {
    name: "gemba-walk-detail",
    path: `/gemba-walk/view?id=${GEMBA_WALK_DETAIL_ID}`,
    file: "app/features/gemba-walk/view/gemba-walk-detail.bones.json",
    apiPath: `/gemba-walk/walks/${GEMBA_WALK_DETAIL_ID}`,
    response: gembaWalkDetailFixture,
    ready: (page) =>
      page.getByRole("heading", { level: 2, name: "Producción - Línea 2" }).waitFor(),
  },
  ...EDIT_FORMS,
];

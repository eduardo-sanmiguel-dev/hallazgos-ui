import type { Locator, Page } from "@playwright/test";

import { captureWrites, mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import {
  emphases,
  touchDrag,
  namesLeft,
  openFilters,
  pickOption,
  recordSharedNames,
  sharedSnapshots as snapshots,
  toast,
  trackEmphasis,
  trackPageErrors,
  waitForDialogGrow,
} from "./support/ui";

// Acciones sobre hallazgos de la tabla: detalle, comentarios, en progreso,
// cierre, reasignación y cancelación. La lista (GET /evidences) viene con
// datos fijos (un hallazgo por estado); las escrituras se interceptan.

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const SUPERVISOR = { id: 7001, name: "E2E Supervisor" };
const OTHER = { id: 7002, name: "E2E Responsable" };
const PLANT = { id: 1, name: "Planta E2E" };

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000).toISOString();

const evidence = (id: number, overrides: Record<string, unknown>) => ({
  id,
  status: "Abierto",
  priorityDays: 3,
  createdAt: daysAgo(10),
  updatedAt: daysAgo(1),
  solutionDate: null,
  startProcessDate: null,
  imgEvidence: "e2e-evidence.png",
  imgProcess: "",
  imgSolution: "",
  description: "E2E descripción del hallazgo",
  descriptionSolution: "",
  manufacturingPlant: { ...PLANT },
  user: { name: "E2E Autor" },
  mainType: {
    name: "Condición insegura",
    requiresEvidence: true,
  },
  secondaryType: { name: "E2E Tipo" },
  supervisors: [{ ...SUPERVISOR }],
  responsibles: [],
  zone: {
    name: "E2E Lugar",
    area: { name: "E2E Zona" },
  },
  process: { name: "E2E Proceso" },
  // Quién lo inició y quién lo cerró: nulos, como en los hallazgos anteriores
  // a que se registrara.
  startedBy: null,
  closedBy: null,
  comments: [
    {
      id: 1,
      comment: "E2E comentario previo",
      user: { name: "E2E Autor" },
      createdAt: daysAgo(2),
    },
  ],
  ...overrides,
});

const EVIDENCES = [
  // Abierto, vencido, comportamiento inseguro, sin responsables asignados.
  evidence(9001, {
    mainType: {
      name: "Comportamiento inseguro",
      requiresEvidence: false,
    },
  }),
  // En progreso, a tiempo, con responsable.
  evidence(9002, {
    status: "En progreso",
    priorityDays: 30,
    createdAt: daysAgo(2),
    startProcessDate: daysAgo(1),
    imgProcess: "e2e-process.png",
    responsibles: [{ ...OTHER }],
    process: null,
  }),
  // Cerrado a tiempo, con imágenes de las tres etapas.
  evidence(9003, {
    status: "Cerrado",
    priorityDays: 7,
    createdAt: daysAgo(6),
    startProcessDate: daysAgo(5),
    solutionDate: daysAgo(3),
    imgProcess: "e2e-process.png",
    imgSolution: "e2e-solution.png",
    zone: { name: "E2E Lugar", area: null },
    startedBy: { name: "E2E Quien inició" },
    closedBy: { name: "E2E Quien cerró" },
  }),
  // Cancelado, sin prioridad ni imágenes.
  evidence(9004, {
    status: "Cancelado",
    priorityDays: null,
    imgEvidence: "",
    comments: [],
  }),
];

/**
 * Abre /hallazgos con la tabla de datos fijos; `asSupervisor` cambia el rol y
 * `data` reemplaza los hallazgos de la tabla.
 */
const openList = async (page: Page, { asSupervisor = false, data = EVIDENCES } = {}) => {
  await mockGet(page, "/evidences", { count: 12, data });
  // Las imágenes del API no existen para estos datos: se sirve un PNG.
  await page.route("**/static/images/**", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG_1X1 }),
  );
  if (asSupervisor) {
    await mockGet(page, "/users/get-information-current-user", {
      ...SUPERVISOR,
      email: "e2e-supervisor@example.com",
      role: "Supervisor",
      isActive: true,
      manufacturingPlants: [PLANT],
      zones: [],
    });
  }
  await mockGet(page, "/users", [SUPERVISOR, OTHER]);
  await page.goto("/hallazgos");
  await expect(page.getByText("E2E Lugar").first()).toBeVisible();
};

const openActions = async (page: Page, id: number) => {
  await page.getByRole("button", { name: `Acciones del hallazgo ${id}` }).click();
  return page.getByRole("menu");
};

/** Botón de la confirmación que aparece antes de cerrar un hallazgo. */
const confirmClose = (page: Page, id: number) =>
  page
    .getByRole("dialog", { name: `¿Cerrar el hallazgo #${id}?` })
    .getByRole("button", { name: "Cerrar hallazgo" });

/** Cerrado y Cancelado no tienen acciones: un ojo abre el detalle. */
const viewDetails = (page: Page, id: number) =>
  page.getByRole("button", { name: `Ver detalles del hallazgo ${id}` }).click();

/** Fila de la tabla por el id del hallazgo (primera columna). */
const rowOf = (page: Page, id: number) =>
  page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: String(id), exact: true }),
  });

test.describe("Hallazgos: acciones", () => {
  // Quién hizo la última reasignación (antes no se registraba): solo en los
  // reasignados.
  test("el detalle dice quién hizo la última reasignación y cuándo", async ({ page }) => {
    await openList(page, {
      data: [
        evidence(9101, {
          status: "Cerrado",
          solutionDate: daysAgo(1),
          reassignedBy: { name: "E2E Quien reasignó" },
          reassignedAt: "2026-10-20T10:30:00",
        }),
        evidence(9102, { status: "Cancelado" }),
      ],
    });

    await viewDetails(page, 9101);
    const reassigned = page.getByRole("dialog", { name: "Hallazgo #9101" });
    await expect(reassigned.getByText("Reasignado por")).toBeVisible();
    await expect(reassigned).toContainText("E2E Quien reasignó");
    await expect(reassigned).toContainText("20/10/2026 10:30 am");
    await reassigned.getByRole("button", { name: "Cerrar" }).click();

    await viewDetails(page, 9102);
    await expect(page.getByRole("dialog", { name: "Hallazgo #9102" })).not.toContainText(
      "Reasignado por",
    );
  });

  // Mismos colores de estatus en todo el sistema (EVIDENCE_STATUS_COLOR):
  // ámbar, azul, verde y gris. Von Restorff: los que piden acción, rellenos
  // con texto blanco; los ya resueltos (83 %), con borde e ícono de su color.
  test("cada estatus con su color en la tabla y un círculo en el filtro", async ({ page }) => {
    await openList(page);
    const strong: [number, string, string][] = [
      [9001, "Abierto", "rgb(180, 83, 9)"],
      [9002, "En progreso", "rgb(29, 78, 216)"],
    ];
    for (const [id, status, color] of strong) {
      const chip = rowOf(page, id).locator(".MuiChip-root").filter({ hasText: status });
      await expect(chip).toHaveCSS("background-color", color);
      await expect(chip).toHaveCSS("color", "rgb(255, 255, 255)");
    }
    const soft: [number, string, string][] = [
      [9003, "Cerrado", "rgb(21, 128, 61)"],
      [9004, "Cancelado", "rgb(107, 114, 128)"],
    ];
    for (const [id, status, color] of soft) {
      const chip = rowOf(page, id).locator(".MuiChip-root").filter({ hasText: status });
      await expect(chip).toHaveAttribute("data-status-emphasis", "soft");
      await expect(chip).toHaveCSS("border-top-color", color);
      await expect(chip.locator(".MuiChip-icon")).toHaveCSS("color", color);
      await expect(chip).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(chip).not.toHaveCSS("color", "rgb(255, 255, 255)");
    }

    await openFilters(page);
    await page.getByLabel("Estatus").click();
    const dots = page.getByRole("listbox").getByRole("option").locator("span[aria-hidden]");
    await expect(dots).toHaveCount(4);
    const colors = await dots.evaluateAll((spans) =>
      spans.map((span) => getComputedStyle(span).backgroundColor),
    );
    expect(new Set(colors).size).toBe(4);
  });

  test("muestra el detalle de cada estado y agrega un comentario (sin guardar)", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    const writes = await captureWrites(page, {
      respond: ({ path }) =>
        path.startsWith("/evidences/add/comment")
          ? {
              comments: [
                ...EVIDENCES[0].comments,
                {
                  id: 2,
                  comment: "E2E comentario nuevo",
                  user: { name: "Usuario pruebas e2e" },
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : {},
    });
    await openList(page);

    // Abierto (comportamiento inseguro, vencido).
    await (await openActions(page, 9001)).getByRole("menuitem", { name: "Ver detalle" }).click();
    const dialog = page.getByRole("dialog", { name: "Hallazgo #9001" });
    // Todo a la vista, sin pestañas: lo observado, el seguimiento por etapas,
    // los datos y los comentarios.
    for (const name of ["Lo que se observó", "Seguimiento", "Datos", "Comentarios (1)"]) {
      await expect(dialog.getByRole("region", { name })).toBeVisible();
    }
    await expect(
      dialog
        .getByRole("region", { name: "Lo que se observó" })
        .getByText("E2E descripción del hallazgo"),
    ).toBeVisible();
    // Las fotos del detalle suelen quedar abajo: se piden al acercarse.
    await expect(dialog.getByRole("img", { name: "Foto del hallazgo" })).toHaveAttribute(
      "loading",
      "lazy",
    );
    // El texto alternativo describe la foto: qué hallazgo, dónde y lo observado.
    await expect(dialog.getByRole("img", { name: "Foto del hallazgo" })).toHaveAttribute(
      "alt",
      /^Foto del hallazgo #9001 .*: E2E descripción del hallazgo$/,
    );
    await dialog
      .getByRole("button", { name: /^Foto del hallazgo #9001 .*\. Ver en grande$/ })
      .click();
    const enlarged = page.getByRole("dialog", { name: "Foto del hallazgo" });
    await expect(enlarged).toBeVisible();
    // La ampliada se ve de inmediato: sin espera.
    await expect(enlarged.getByRole("img").first()).toHaveAttribute("loading", "eager");
    await page.getByRole("button", { name: "Cerrar imagen" }).click();

    await expect(dialog.getByText("E2E comentario previo")).toBeVisible();
    // Ctrl + Enter también envía.
    await dialog.getByLabel("Agregar comentario").fill("E2E comentario nuevo");
    await dialog.getByLabel("Agregar comentario").press("Control+Enter");
    await expect(toast(page, "Comentario agregado correctamente")).toBeVisible();
    await expect(dialog.getByText("E2E comentario nuevo")).toBeVisible();
    expect(writes).toEqual([
      {
        method: "POST",
        path: "/evidences/add/comment/9001",
        body: { comment: "E2E comentario nuevo" },
      },
    ]);
    await dialog.getByRole("button", { name: "Cerrar" }).click();

    // En progreso desde el menú; Cerrado y Cancelado desde el ojo.
    await (await openActions(page, 9002)).getByRole("menuitem", { name: "Ver detalle" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Cerrado con las tres fotos: el seguimiento dice quién inició y quién
    // cerró, y el visor pasa de una foto a otra.
    await viewDetails(page, 9003);
    const followUp = page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("region", { name: "Seguimiento" });
    await expect(followUp).toContainText("E2E Quien inició");
    await expect(followUp).toContainText("E2E Quien cerró");
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: /^Foto de la solución #9003 .*\. Ver en grande$/ })
      .click();
    const viewer = page.getByRole("dialog", { name: "Foto de la solución" });
    await expect(viewer).toContainText("3 de 3");
    await viewer.getByRole("button", { name: "Foto siguiente" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toContainText("1 de 3");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("dialog", { name: "Foto de la solución" })).toContainText("3 de 3");
    await page.getByRole("button", { name: "Foto anterior" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toContainText("2 de 3");
    await page.getByRole("button", { name: "Foto siguiente" }).click();
    // Escape cierra solo el visor; el detalle sigue abierto.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Hallazgo #9003" })).toBeVisible();
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: "Cerrar" })
      .click();

    // Cancelado, sin fotos ni comentarios.
    await viewDetails(page, 9004);
    const cancelled = page.getByRole("dialog", { name: "Hallazgo #9004" });
    await expect(cancelled.getByText("Sin evidencia fotográfica")).toBeVisible();
    await expect(cancelled.getByRole("heading", { name: "Cancelado", level: 4 })).toBeVisible();
    await expect(cancelled.getByText("Todavía no hay comentarios.")).toBeVisible();
    await cancelled.getByRole("button", { name: "Cerrar" }).click();

    for (const id of [9003, 9004]) {
      await viewDetails(page, id);
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    // El chip de estado también abre el detalle.
    await page.getByRole("button", { name: "Cancelado" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("miniaturas y visor avisan mientras llega cada foto y si no se pudo cargar", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await openList(page);
    // Con mala señal: la foto del progreso se retiene y la del hallazgo falla.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/static/images/**", async (route) => {
      const url = route.request().url();
      if (url.includes("e2e-evidence")) return route.fulfill({ status: 404 });
      if (url.includes("e2e-process")) await held;
      return route.fulfill({ contentType: "image/png", body: PNG_1X1 });
    });

    await viewDetails(page, 9003);
    const detail = page.getByRole("dialog", { name: "Hallazgo #9003" });
    const thumb = (title: string) =>
      detail.getByRole("button", { name: new RegExp(`^${title} #9003 .*\\. Ver en grande$`) });
    // Miniaturas: cada una con su estado; "Ampliar" solo sobre la que llegó.
    for (const title of ["Foto del hallazgo", "Foto del progreso", "Foto de la solución"])
      await thumb(title).scrollIntoViewIfNeeded();
    await expect(thumb("Foto del hallazgo").getByRole("status")).toHaveText(
      "No se pudo cargar la foto.",
    );
    await expect(thumb("Foto del progreso").getByRole("status")).toHaveText("Cargando foto…");
    await expect(thumb("Foto de la solución").getByRole("status")).toBeHidden();
    await expect(thumb("Foto de la solución").getByText("Ampliar")).toBeVisible();
    await expect(thumb("Foto del progreso").getByText("Ampliar")).toBeHidden();

    await thumb("Foto de la solución").click();
    const loaded = (dialog: ReturnType<Page["getByRole"]>) =>
      dialog
        .getByRole("img")
        .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    const solution = page.getByRole("dialog", { name: "Foto de la solución" });
    await expect.poll(() => loaded(solution)).toBe(true);
    // Las demás fotos de la tira se precargan fuera de la vista (aria-hidden):
    // el aviso que cuenta es el de la foto a la vista.
    await expect(solution.getByRole("status")).toHaveCount(0);

    // La siguiente no ha llegado: se avisa y no queda la anterior a la vista
    // bajo el título nuevo.
    await page.getByRole("button", { name: "Foto anterior" }).click();
    const progress = page.getByRole("dialog", { name: "Foto del progreso" });
    await expect(progress.getByRole("status")).toHaveText("Cargando foto…");
    await expect(progress.getByRole("img")).toHaveCount(1);
    expect(await loaded(progress)).toBe(false);
    release();
    await expect.poll(() => loaded(progress)).toBe(true);
    await expect(progress.getByRole("status")).toHaveCount(0);

    // La del hallazgo no se pudo bajar.
    await page.getByRole("button", { name: "Foto anterior" }).click();
    await expect(
      page.getByRole("dialog", { name: "Foto del hallazgo" }).getByRole("status"),
    ).toHaveText("No se pudo cargar la foto.");
    expect(errors).toEqual([]);
  });

  test("pasa un hallazgo a En progreso con imagen (sin guardar)", async ({ page }) => {
    const writes = await captureWrites(page);
    await openList(page);

    await (
      await openActions(page, 9001)
    )
      .getByRole("menuitem", { name: "Iniciar proceso" })
      .click();
    const dialog = page.getByRole("dialog", {
      name: /^Iniciar hallazgo #\d+/,
    });
    const save = dialog.getByRole("button", { name: "Guardar inicio" });
    await expect(save).toBeDisabled();
    await dialog.getByLabel("Subir foto").setInputFiles({
      name: "proceso.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    await expect(dialog.getByAltText("Vista previa de la evidencia")).toBeVisible();
    await save.click();
    await expect(toast(page, /^Hallazgo #\d+ en progreso$/)).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe("/evidences/process/9001");
    expect(String(writes[0].body)).toMatch(/filename="[0-9a-f-]{36}-process\.png"/);
  });

  test("un supervisor cierra un hallazgo de comportamiento inseguro (sin guardar)", async ({
    page,
  }) => {
    const writes = await captureWrites(page);
    await openList(page, { asSupervisor: true });

    await (
      await openActions(page, 9001)
    )
      .getByRole("menuitem", { name: "Cerrar hallazgo" })
      .click();
    const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
    await expect(dialog.getByText("Lo que se observó:")).toBeVisible();
    const save = dialog.getByRole("button", { name: "Guardar cierre" });
    await expect(save).toBeDisabled();
    await dialog.locator("#description-multiline-solution").fill("E2E se habló con el equipo");
    await save.click();
    // Cerrar es irreversible: primero se confirma.
    expect(writes).toEqual([]);
    await confirmClose(page, 9001).click();
    await expect(toast(page, /^Hallazgo #\d+ cerrado$/)).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe("/evidences/solution/9001");
    expect(String(writes[0].body)).toContain("E2E se habló con el equipo");
  });

  test("el cierre no dice cuántos quedan si el hallazgo no era de quien lo cierra", async ({
    page,
  }) => {
    await captureWrites(page);
    const counts: string[] = [];
    await openList(page, { asSupervisor: true });
    page.on("request", (request) => {
      if (request.url().includes("responsibleIds=")) counts.push(request.url());
    });
    await (
      await openActions(page, 9001)
    )
      .getByRole("menuitem", { name: "Cerrar hallazgo" })
      .click();
    const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
    await dialog.locator("#description-multiline-solution").fill("E2E se habló con el equipo");
    await dialog.getByRole("button", { name: "Guardar cierre" }).click();
    await confirmClose(page, 9001).click();
    await expect(toast(page, "Hallazgo #9001 cerrado")).toBeVisible();
    await expect(toast(page, "Quedó registrado con su solución.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(counts).toEqual([]);
  });

  // Peak-end: cerrar uno de los suyos dice cuántos le quedan; el último es
  // el mejor momento y se celebra más.
  for (const [open, detail] of [
    [2, "Te quedan 2 hallazgos abiertos a tu cargo."],
    [1, "Te queda 1 hallazgo abierto a tu cargo."],
    [0, "Ya no tienes hallazgos abiertos a tu cargo."],
  ] as const) {
    test(`cerrar uno de los suyos dice cuántos le quedan (${open})`, async ({ page }) => {
      await captureWrites(page);
      await openList(page, {
        asSupervisor: true,
        data: [
          evidence(9001, {
            mainType: { name: "Comportamiento inseguro", requiresEvidence: false },
            responsibles: [{ ...SUPERVISOR }],
          }),
        ],
      });
      const counts: URL[] = [];
      await page.route(/\/evidences\?.*responsibleIds=/, (route) => {
        counts.push(new URL(route.request().url()));
        return route.fulfill({ json: { data: [], count: open } });
      });
      await (
        await openActions(page, 9001)
      )
        .getByRole("menuitem", { name: "Cerrar hallazgo" })
        .click();
      const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
      await dialog.locator("#description-multiline-solution").fill("E2E se habló con el equipo");
      await dialog.getByRole("button", { name: "Guardar cierre" }).click();
      await confirmClose(page, 9001).click();

      await expect(toast(page, "Hallazgo #9001 cerrado")).toBeVisible();
      await expect(toast(page, detail)).toBeVisible();
      expect(counts).toHaveLength(1);
      expect(Object.fromEntries(counts[0].searchParams)).toMatchObject({
        limit: "1",
        responsibleIds: String(SUPERVISOR.id),
        statuses: "Abierto,En progreso",
      });
      // Un solo aviso: el conteo actualiza el de cierre, no agrega otro.
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
    });
  }

  test("si falla el conteo, el cierre se queda como está y sin aviso de error", async ({
    page,
  }) => {
    await captureWrites(page);
    await openList(page, {
      asSupervisor: true,
      data: [
        evidence(9001, {
          mainType: { name: "Comportamiento inseguro", requiresEvidence: false },
          responsibles: [{ ...SUPERVISOR }],
        }),
      ],
    });
    let asked = false;
    await page.route(/\/evidences\?.*responsibleIds=/, (route) => {
      asked = true;
      return route.fulfill({
        status: 500,
        json: { statusCode: 500, code: "INTERNAL_ERROR", message: "Error", error: "Error" },
      });
    });
    await (
      await openActions(page, 9001)
    )
      .getByRole("menuitem", { name: "Cerrar hallazgo" })
      .click();
    const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
    await dialog.locator("#description-multiline-solution").fill("E2E se habló con el equipo");
    await dialog.getByRole("button", { name: "Guardar cierre" }).click();
    await confirmClose(page, 9001).click();

    await expect.poll(() => asked).toBe(true);
    await expect(toast(page, "Quedó registrado con su solución.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
  });

  test("un supervisor cierra una condición con imagen (sin guardar)", async ({ page }) => {
    const writes = await captureWrites(page);
    await openList(page, { asSupervisor: true });

    await (
      await openActions(page, 9002)
    )
      .getByRole("menuitem", { name: "Cerrar hallazgo" })
      .click();
    const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
    // Clasificación con foto obligatoria: sin imagen no se puede guardar.
    await expect(dialog.getByRole("button", { name: "Guardar cierre" })).toBeDisabled();
    await dialog.getByLabel("Subir foto").setInputFiles({
      name: "solucion.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    await expect(dialog.getByAltText("Vista previa de la evidencia")).toBeVisible();
    await dialog.getByRole("button", { name: "Guardar cierre" }).click();
    await confirmClose(page, 9002).click();
    await expect(toast(page, /^Hallazgo #\d+ cerrado$/)).toBeVisible();
    expect(String(writes[0].body)).toMatch(/filename="[0-9a-f-]{36}-solution\.png"/);
  });

  // La bandera del catálogo decide, no el nombre: un "comportamiento inseguro"
  // con la bandera en true (o sin ella en la respuesta) exige la foto.
  for (const [label, mainType] of [
    ["bandera en true", { requiresEvidence: true }],
    ["sin bandera", {}],
  ] as const) {
    test(`al cerrar exige la foto según la bandera (${label})`, async ({ page }) => {
      await openList(page, {
        asSupervisor: true,
        data: [
          evidence(9001, {
            mainType: {
              name: "Comportamiento inseguro",
              ...mainType,
            },
          }),
        ],
      });

      await (
        await openActions(page, 9001)
      )
        .getByRole("menuitem", { name: "Cerrar hallazgo" })
        .click();
      const dialog = page.getByRole("dialog", {
        name: /^Cerrar hallazgo #\d+/,
      });
      await expect(dialog.locator("#description-multiline-solution")).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: "Guardar cierre" })).toBeDisabled();
    });
  }

  test("al cerrar, 'Revisar' no envía nada y conserva lo capturado", async ({ page }) => {
    const writes = await captureWrites(page);
    await openList(page, { asSupervisor: true });

    await (
      await openActions(page, 9001)
    )
      .getByRole("menuitem", { name: "Cerrar hallazgo" })
      .click();
    const dialog = page.getByRole("dialog", { name: /^Cerrar hallazgo #\d+/ });
    await dialog.locator("#description-multiline-solution").fill("E2E todavía no");
    await dialog.getByRole("button", { name: "Guardar cierre" }).click();

    const confirm = page.getByRole("dialog", {
      name: "¿Cerrar el hallazgo #9001?",
    });
    await expect(
      confirm.getByText("Ya no se podrá modificar y se enviará un aviso por correo."),
    ).toBeVisible();
    await confirm.getByRole("button", { name: "Revisar" }).click();

    await expect(confirm).toHaveCount(0);
    await expect(dialog.locator("#description-multiline-solution")).toHaveValue("E2E todavía no");
    expect(writes).toEqual([]);
  });

  // Change blindness: tras una acción la fila cambiaba en su lugar sin
  // señal, o desaparecía si ya no cumplía los filtros.
  const reassignTo = async (page: Page, id: number) => {
    await (await openActions(page, id)).getByRole("menuitem", { name: "Reasignar" }).click();
    const dialog = page.getByRole("dialog", { name: "Reasignar responsables" });
    await pickOption(page, "Responsable", OTHER.name);
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(toast(page, "Responsables reasignados correctamente")).toBeVisible();
  };

  test("tras una acción, la fila del hallazgo destella al recargar", async ({ page }) => {
    await captureWrites(page);
    await trackEmphasis(page);
    await openList(page);
    await reassignTo(page, 9001);

    await expect
      .poll(() => emphases(page))
      .toEqual([{ target: "9001", pop: false, whileEntering: false }]);
    await expect(page.getByText("ya no aparece con los filtros aplicados")).toHaveCount(0);
  });

  test("si tras la acción ya no aparece con los filtros, lo dice y ofrece verlo", async ({
    page,
  }) => {
    await captureWrites(page);
    await trackEmphasis(page);
    await openList(page);
    // La recarga ya no lo trae (p. ej. filtro "Abierto" y pasó a otro estatus).
    await mockGet(page, "/evidences", {
      count: 11,
      data: EVIDENCES.filter((evidence) => evidence.id !== 9001),
    });
    await reassignTo(page, 9001);

    const notice = toast(page, "El hallazgo #9001 ya no aparece con los filtros aplicados");
    await expect(notice).toBeVisible();
    expect(await emphases(page)).toEqual([]);

    await page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "ya no aparece" })
      .getByRole("button", { name: "Ver" })
      .click();
    await expect(page).toHaveURL(/\/hallazgos\?evidenceId=9001$/);
  });

  test("reasigna responsables (sin guardar)", async ({ page }) => {
    const writes = await captureWrites(page);
    await openList(page);

    await (await openActions(page, 9001)).getByRole("menuitem", { name: "Reasignar" }).click();
    const dialog = page.getByRole("dialog", { name: "Reasignar responsables" });
    // Sin responsables asignados, parte de los supervisores.
    await dialog.getByRole("button", { name: `Quitar a ${SUPERVISOR.name}` }).click();
    await expect(dialog.getByRole("button", { name: "Guardar" })).toBeDisabled();

    await pickOption(page, "Responsable", OTHER.name);
    await pickOption(page, "Responsable", OTHER.name);
    await expect(dialog.getByRole("button", { name: `Quitar a ${OTHER.name}` })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(toast(page, "Responsables reasignados correctamente")).toBeVisible();

    expect(writes).toEqual([
      {
        method: "PATCH",
        path: "/evidences/reassign/9001",
        body: expect.objectContaining({ responsibleIds: [OTHER.id] }),
      },
    ]);
  });

  test("cancela un hallazgo tras confirmar (sin guardar)", async ({ page }) => {
    const writes = await captureWrites(page);
    await openList(page);

    await (await openActions(page, 9002)).getByRole("menuitem", { name: "Cancelar" }).click();
    const confirm = page.getByRole("dialog", { name: "¿Cancelar el hallazgo #9002?" });
    // Dice lo que de verdad pasa (antes "¿Desea cancelar/eliminar…?").
    await expect(confirm).toContainText("seguirá en la lista");
    await confirm.getByRole("button", { name: "Volver" }).click();
    expect(writes).toEqual([]);

    await (await openActions(page, 9002)).getByRole("menuitem", { name: "Cancelar" }).click();
    await confirm.getByRole("button", { name: "Cancelar hallazgo" }).click();
    await expect(toast(page, "Hallazgo #9002 cancelado")).toBeVisible();
    expect(writes[0]).toMatchObject({
      method: "DELETE",
      path: "/evidences/9002",
    });
  });

  test("pagina la tabla", async ({ page }) => {
    await openList(page);
    const request = page.waitForRequest(
      (r) =>
        new URL(r.url()).pathname.endsWith("/api/v1/evidences") &&
        new URL(r.url()).searchParams.get("page") === "2",
    );
    await page.getByRole("button", { name: "Página siguiente" }).click();
    await request;
    await page.getByLabel(/Filas por página|Rows per page/).click();
    await page.getByRole("option", { name: "10" }).click();
  });

  test("un usuario con permisos especiales puede cerrar y cancelar", async ({ page }) => {
    const email = "e2e-especial@example.com";
    await mockGet(page, "/users/get-information-current-user", {
      id: 7301,
      name: "E2E Especial",
      email,
      role: "General",
      isActive: true,
      manufacturingPlants: [PLANT],
      zones: [],
      // Calculados por el API: ya no se envían las listas de correos.
      evidencePermissions: { supervisorOverride: true, cancelEvidence: true },
    });
    await openList(page);

    const menu = await openActions(page, 9002);
    await expect(menu.getByRole("menuitem", { name: "Cerrar hallazgo" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Reasignar" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Cancelar" })).toBeVisible();
  });

  test("amplía las imágenes de cada etapa de un hallazgo cerrado", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openList(page);
    await viewDetails(page, 9003);
    const dialog = page.getByRole("dialog");
    for (const alt of ["Foto del hallazgo", "Foto del progreso", "Foto de la solución"]) {
      await dialog.getByAltText(alt).click();
      await page.getByRole("button", { name: "Cerrar imagen" }).click();
      await expect(page.getByRole("button", { name: "Cerrar imagen" })).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
  test("cerrados y cancelados muestran un ojo en lugar del menú de acciones", async ({ page }) => {
    await openList(page);

    for (const id of [9001, 9002]) {
      await expect(page.getByRole("button", { name: `Acciones del hallazgo ${id}` })).toBeVisible();
      await expect(
        page.getByRole("button", { name: `Ver detalles del hallazgo ${id}` }),
      ).toHaveCount(0);
    }
    for (const id of [9003, 9004]) {
      await expect(
        page.getByRole("button", { name: `Ver detalles del hallazgo ${id}` }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: `Acciones del hallazgo ${id}` })).toHaveCount(
        0,
      );
    }
  });

  test("lo vencido se aísla: junto al estatus y con marca roja en la fila", async ({ page }) => {
    await openList(page);
    const overdue = rowOf(page, 9001);
    await expect(overdue).toHaveAttribute("data-overdue", "true");
    const statusCell = overdue.getByRole("cell").filter({ hasText: "Abierto" });
    await expect(statusCell.getByText("Vencido hace 7 días")).toBeVisible();
    await expect(overdue.locator("> :first-child")).toHaveCSS("box-shadow", /inset/);
    // Una sola marca, en la orilla (no también en la primera celda de datos).
    await expect(overdue.locator("> :nth-child(2)")).toHaveCSS("box-shadow", "none");
    // Sin repetir «Vencido» ni un tiempo restante negativo en la columna de plazo.
    await expect(overdue.getByText("Vencido", { exact: true })).toHaveCount(0);
    await expect(overdue).not.toContainText("Tiempo restante: -");

    // A tiempo, cerrado y cancelado: sin marca.
    for (const id of [9002, 9003, 9004]) {
      await expect(rowOf(page, id)).not.toHaveAttribute("data-overdue");
      await expect(rowOf(page, id).locator("> :first-child")).toHaveCSS("box-shadow", "none");
    }
  });

  test("la acción de cada fila mide 40 px (Fitts: antes 34, al final de la fila)", async ({
    page,
  }) => {
    await openList(page);
    for (const name of ["Acciones del hallazgo 9001", "Ver detalles del hallazgo 9003"]) {
      const box = await page.getByRole("button", { name }).boundingBox();
      // ~40 (la fila puede entrar con una escala que redondea a 39.8).
      expect(box?.width).toBeGreaterThan(39);
      expect(box?.height).toBeGreaterThan(39);
    }
  });

  test("un hallazgo cerrado muestra la duración exacta junto a la resolución", async ({ page }) => {
    await openList(page);

    // Creado hace 6 días y cerrado hace 3: duración exacta de 3 días.
    const closed = rowOf(page, 9003);
    await expect(closed).toContainText("Resuelto en:");
    await expect(closed.getByText("Duración: 3d", { exact: true })).toBeVisible();
    await expect(closed.getByText("En tiempo")).toBeVisible();

    // Los que no están cerrados no tienen duración.
    for (const id of [9001, 9002, 9004]) {
      await expect(rowOf(page, id)).not.toContainText("Duración:");
    }
  });

  test("clic en la fila abre el detalle; el menú de acciones no", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openList(page);

    await rowOf(page, 9001).getByText("E2E Lugar").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("E2E descripción del hallazgo").first()).toBeVisible();
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);

    // El botón de acciones abre su menú, sin abrir también el detalle.
    const menu = await openActions(page, 9001);
    await expect(menu).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Elegir una opción del menú (en un portal) tampoco dispara la fila.
    await menu.getByRole("menuitem", { name: "Reasignar" }).click();
    await expect(page.getByRole("dialog", { name: "Reasignar responsables" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
  test("sin editar no repite la fecha de actualización (tabla y detalle)", async ({ page }) => {
    // Al inicio de un minuto: +1 s no cruza al siguiente.
    const created = new Date(Math.floor(Date.parse(daysAgo(3)) / 60_000) * 60_000).toISOString();
    const sameMinute = new Date(Date.parse(created) + 1_000).toISOString();
    await openList(page, {
      data: [
        // Recién creado: actualización 1 s después (se ve igual).
        evidence(9101, { createdAt: created, updatedAt: sameMinute }),
        // Editado después.
        evidence(9102, { createdAt: created, updatedAt: daysAgo(1) }),
      ],
    });

    await expect(rowOf(page, 9101)).toContainText("Registrado");
    await expect(rowOf(page, 9101)).not.toContainText("Actualizado");
    await expect(rowOf(page, 9102)).toContainText("Actualizado");
    // Abierto: sin "Cerrado" ni un "-" de relleno.
    await expect(rowOf(page, 9101)).not.toContainText("Cerrado");

    await (await openActions(page, 9101)).getByRole("menuitem", { name: "Ver detalle" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Registro", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Última actualización")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cerrar" }).click();

    await (await openActions(page, 9102)).getByRole("menuitem", { name: "Ver detalle" }).click();
    await expect(page.getByRole("dialog").getByText("Última actualización")).toBeVisible();
  });
});

// Celular (C1, C4): tarjetas en lugar de la tabla, con el estatus, el plazo y
// la acción principal a la vista; diálogos de iniciar y cerrar a pantalla
// completa.
test.describe("Hallazgos en celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  const card = (page: Page, id: number) => page.getByRole("listitem", { name: `Hallazgo ${id}` });

  test("muestra tarjetas con estatus, lugar, tipo, responsable y plazo", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openList(page);

    await expect(page.getByRole("table")).toHaveCount(0);

    // Abierto y vencido: el administrador lo puede iniciar.
    const open = card(page, 9001);
    await expect(open.getByText("Hallazgo #9001")).toBeVisible();
    await expect(open.getByText("Abierto")).toBeVisible();
    await expect(open).toContainText("E2E Tipo");
    await expect(open).toContainText("E2E Lugar (E2E Zona)");
    await expect(open).toContainText("E2E Supervisor");
    await expect(open.getByText("Vencido")).toBeVisible();
    await expect(open).toContainText("hace 7 días");
    await expect(open.getByRole("button", { name: "Iniciar" })).toBeVisible();

    // En progreso, a tiempo, con responsable. El administrador no cierra.
    const inProgress = card(page, 9002);
    await expect(inProgress).toContainText("Quedan 28 días");
    await expect(inProgress).toContainText("E2E Responsable");
    await expect(inProgress.getByRole("button", { name: /^(Iniciar|Cerrar)$/ })).toHaveCount(0);

    // Cerrado: en cuántos días se resolvió. Cancelado: sin plazo.
    await expect(card(page, 9003)).toContainText("Resuelto en 3 días");
    await expect(card(page, 9003).getByText("En tiempo")).toBeVisible();
    await expect(card(page, 9004)).not.toContainText("Plazo");

    // Tocar la tarjeta abre el detalle, con los mismos chips.
    await open.getByText("E2E Tipo").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("E2E descripción del hallazgo").first()).toBeVisible();
    await expect(dialog.getByText("Vencido")).toBeVisible();
    await expect(dialog.getByText("Abierto").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("una sola acción principal: «Nuevo» de la barra; las tarjetas, con borde", async ({
    page,
  }) => {
    await openList(page);
    await expect(page.getByRole("button", { name: "Crear hallazgo" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Nuevo hallazgo" })).toBeVisible();
    const start = card(page, 9001).getByRole("button", { name: "Iniciar" });
    await expect(start).toHaveClass(/MuiButton-outlined/);
    // Sin relleno verde: texto de color sobre el fondo de la tarjeta.
    await expect(start).not.toHaveCSS("color", "rgb(255, 255, 255)");
    const [buttonBg, cardBg] = await Promise.all([
      start.evaluate((element) => getComputedStyle(element).backgroundColor),
      card(page, 9001).evaluate((element) => getComputedStyle(element).backgroundColor),
    ]);
    expect(buttonBg).toBe(cardBg);
  });

  test("la tarjeta vencida lleva borde rojo a la izquierda; las demás no", async ({ page }) => {
    await openList(page);
    const overdue = card(page, 9001);
    await expect(overdue).toHaveAttribute("data-overdue", "true");
    await expect(overdue).toHaveCSS("border-left-width", "4px");
    await expect(card(page, 9002)).not.toHaveAttribute("data-overdue");
    await expect(card(page, 9002)).toHaveCSS("border-left-width", "1px");
    const [red, other] = await Promise.all([
      overdue.evaluate((element) => getComputedStyle(element).borderLeftColor),
      card(page, 9002).evaluate((element) => getComputedStyle(element).borderLeftColor),
    ]);
    expect(red).not.toBe(other);
  });

  test("la acción principal abre su diálogo a pantalla completa (Iniciar y Cerrar)", async ({
    page,
  }) => {
    await openList(page, { asSupervisor: true });

    // Abierto: la principal es Iniciar; Cerrar queda en "Más acciones".
    await card(page, 9001).getByRole("button", { name: "Iniciar" }).click();
    const start = page.getByRole("dialog", { name: "Iniciar hallazgo #9001" });
    await expect(start).toBeVisible();
    // Crece desde el botón: se mide ya completo.
    await waitForDialogGrow(page);
    expect((await start.boundingBox())?.width).toBe(390);
    await start.getByRole("button", { name: "Cerrar" }).click();
    await expect(start).toHaveCount(0);

    await card(page, 9001).getByRole("button", { name: "Más acciones del hallazgo 9001" }).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Cerrar hallazgo" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Reasignar" })).toBeVisible();
    await page.keyboard.press("Escape");

    // En progreso: la principal es Cerrar.
    await card(page, 9002).getByRole("button", { name: "Cerrar" }).click();
    const close = page.getByRole("dialog", { name: "Cerrar hallazgo #9002" });
    await expect(close).toBeVisible();
    await waitForDialogGrow(page);
    expect((await close.boundingBox())?.width).toBe(390);
  });

  test("al cerrar con foto muestra el progreso de subida y, ya subida, qué hace", async ({
    page,
  }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    // Con la red interceptada el navegador no emite progreso de subida: se
    // simula un 40 % en cada envío con cuerpo (como lo reportaría la red) y
    // el 100 % cuando la prueba lo pida.
    await page.addInitScript(() => {
      const originalSend = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "send")!
        .value as (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) => void;
      const send = (target: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) =>
        originalSend.call(target, body);
      XMLHttpRequest.prototype.send = function (body) {
        send(this, body);
        if (body instanceof FormData) {
          const progress = (loaded: number) =>
            this.upload.dispatchEvent(
              new ProgressEvent("progress", { lengthComputable: true, loaded, total: 100 }),
            );
          setTimeout(() => progress(40));
          (window as unknown as { __uploadDone: () => void }).__uploadDone = () => progress(100);
        }
      };
    });
    await page.route("**/api/v1/evidences/solution/9002", async (route) => {
      await held;
      await route.fulfill({ status: 201, json: { id: 9002 } });
    });
    await openList(page, { asSupervisor: true });

    await card(page, 9002).getByRole("button", { name: "Cerrar" }).click();
    const dialog = page.getByRole("dialog", { name: "Cerrar hallazgo #9002" });
    await dialog.getByLabel("Subir foto").setInputFiles({
      name: "solucion.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    await dialog.getByRole("button", { name: "Guardar cierre" }).click();
    await confirmClose(page, 9002).click();

    await expect(dialog.getByText(/Subiendo foto… 40%/)).toBeVisible();
    const bar = dialog.getByRole("progressbar", { name: "Progreso de subida" });
    await expect(bar).toHaveAttribute("aria-valuenow", "40");
    // Ya subió, pero la API sigue guardando (y avisando): antes se quedaba en
    // "Subiendo foto… 100%" y parecía atorado. La barra pasa a espera sin
    // medida.
    await page.evaluate(() => (window as unknown as { __uploadDone: () => void }).__uploadDone());
    await expect(dialog.getByText("Guardando cierre y avisando por correo…")).toBeVisible();
    await expect(dialog.getByText(/Subiendo foto/)).toHaveCount(0);
    await expect(bar).not.toHaveAttribute("aria-valuenow");
    release();
    await expect(toast(page, /^Hallazgo #\d+ cerrado$/)).toBeVisible();
  });
});

// Borrador local del cierre (C3): la foto y la descripción quedan en el
// dispositivo por hallazgo; al volver a abrir el cierre se ofrece recuperarlo.
test.describe("Hallazgos: borrador del cierre", () => {
  test("al volver a abrir el cierre ofrece recuperar la foto y la descripción", async ({
    page,
  }) => {
    await openList(page, { asSupervisor: true });

    const openClose = async () => {
      await (
        await openActions(page, 9001)
      )
        .getByRole("menuitem", { name: "Cerrar hallazgo" })
        .click();
      return page.getByRole("dialog", { name: "Cerrar hallazgo #9001" });
    };

    let dialog = await openClose();
    await dialog.locator("#description-multiline-solution").fill("E2E borrador del cierre");
    await dialog.getByLabel("Subir foto").setInputFiles({
      name: "solucion.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    // La foto se comprime antes de mostrarse (puede pasar de 1 s): se espera
    // su vista previa y luego el guardado automático (~0.8 s), y se cierra el
    // diálogo sin enviar.
    await expect(dialog.getByAltText("Vista previa de la evidencia")).toBeVisible();
    await page.waitForTimeout(1_500);
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(dialog).toHaveCount(0);

    dialog = await openClose();
    await expect(dialog.getByText("Tienes un borrador")).toBeVisible();
    await dialog.getByRole("button", { name: "Recuperar" }).click();
    await expect(dialog.locator("#description-multiline-solution")).toHaveValue(
      "E2E borrador del cierre",
    );
    await expect(dialog.getByAltText("Vista previa de la evidencia")).toBeVisible();

    // Otro hallazgo no ve este borrador.
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    await card9002Close(page);
  });
});

/** Abre el cierre de 9002 (en progreso) y comprueba que no hay borrador. */
const card9002Close = async (page: Page) => {
  await (await openActions(page, 9002)).getByRole("menuitem", { name: "Cerrar hallazgo" }).click();
  const dialog = page.getByRole("dialog", { name: "Cerrar hallazgo #9002" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Tienes un borrador")).toHaveCount(0);
};

test.describe("Hallazgos en celular: menú y paginación de las tarjetas", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  const card = (page: Page, id: number) => page.getByRole("listitem", { name: `Hallazgo ${id}` });

  test("cada opción del menú abre su diálogo y se puede cerrar sin cambios", async ({ page }) => {
    const errors = trackPageErrors(page);
    const writes = await captureWrites(page);
    await openList(page);

    // El título de la tarjeta también abre el detalle.
    await card(page, 9001).getByRole("button", { name: "Hallazgo #9001" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const more = card(page, 9001).getByRole("button", { name: "Más acciones del hallazgo 9001" });
    await more.click();
    await page.getByRole("menuitem", { name: "Ver detalle" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await more.click();
    await page.getByRole("menuitem", { name: "Reasignar" }).click();
    const reassign = page.getByRole("dialog");
    await expect(reassign).toBeVisible();
    await reassign.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await more.click();
    await page.getByRole("menuitem", { name: "Reasignar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await more.click();
    await page.getByRole("menuitem", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("las tarjetas se paginan y se puede cambiar cuántas se ven", async ({ page }) => {
    await openList(page);
    const requests: URL[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith("/api/v1/evidences")) requests.push(url);
    });

    await page.getByRole("button", { name: /Página siguiente|Ir a la página siguiente/ }).click();
    await expect.poll(() => requests.at(-1)?.searchParams.get("page")).toBe("2");

    await page.getByRole("combobox", { name: /Filas por página|Por página/ }).click();
    await page.getByRole("option", { name: "25" }).click();
    await expect.poll(() => requests.at(-1)?.searchParams.get("limit")).toBe("25");
  });
});

// Shared element al abrir un hallazgo (View Transitions): en celular la
// tarjeta crece hasta ser el detalle; en la tabla viajan el número y el
// estatus. Al cerrar, el camino inverso. Antes, el detalle subía desde abajo.
test.describe("Hallazgos: shared element al abrir el detalle", () => {
  const ALL = ["evidence-card", "evidence-status", "evidence-title"];

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("la tarjeta crece hasta ser el detalle y al cerrar vuelve a ella", async ({ page }) => {
      const errors = trackPageErrors(page);
      await recordSharedNames(page);
      await openList(page);

      const card = page.getByRole("listitem", { name: "Hallazgo 9001" });
      await card.getByText("E2E Lugar (E2E Zona)").click();
      const dialog = page.getByRole("dialog", { name: "Hallazgo #9001" });
      await expect(dialog).toBeVisible();
      // Antes: la tarjeta, su número y su estatus. Después: los del detalle
      // (un nombre repetido cancelaría la transición).
      await expect.poll(async () => (await snapshots(page))[0]?.after).toEqual(ALL);
      expect((await snapshots(page))[0].before).toEqual(ALL);
      // Mientras está abierto, los nombres son solo los del detalle.
      expect(await namesLeft(page)).toBe(3);

      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect.poll(async () => (await snapshots(page))[1]?.after).toEqual(ALL);
      expect((await snapshots(page))[1].before).toEqual(ALL);
      // Terminada la transición, la tarjeta ya no lleva nombre.
      await expect.poll(() => namesLeft(page)).toBe(0);
      expect(await snapshots(page)).toHaveLength(2);
      expect(errors).toEqual([]);
    });

    test("desde el menú «Ver detalles» también viaja su tarjeta", async ({ page }) => {
      await recordSharedNames(page);
      await openList(page);

      const card = page.getByRole("listitem", { name: "Hallazgo 9001" });
      await card.getByRole("button", { name: "Más acciones del hallazgo 9001" }).click();
      await page.getByRole("menuitem", { name: "Ver detalle" }).click();
      await expect(page.getByRole("dialog", { name: "Hallazgo #9001" })).toBeVisible();
      await expect.poll(async () => (await snapshots(page))[0]?.after).toEqual(ALL);
      expect((await snapshots(page))[0].before).toEqual(ALL);
    });

    test("con 'reducir movimiento' el detalle abre y cierra como antes", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await recordSharedNames(page);
      await openList(page);

      await page
        .getByRole("listitem", { name: "Hallazgo 9001" })
        .getByRole("button", { name: "Hallazgo #9001" })
        .click();
      const dialog = page.getByRole("dialog", { name: "Hallazgo #9001" });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      expect(await snapshots(page)).toEqual([]);
      expect(await namesLeft(page)).toBe(0);
    });
  });

  test("en la tabla viajan el número y el estatus de la fila", async ({ page }) => {
    const errors = trackPageErrors(page);
    await recordSharedNames(page);
    await openList(page);

    await rowOf(page, 9001).getByText("E2E Lugar").first().click();
    const dialog = page.getByRole("dialog", { name: "Hallazgo #9001" });
    await expect(dialog).toBeVisible();
    // La fila no crece: solo el número y el estatus; el detalle entra completo.
    await expect.poll(async () => (await snapshots(page))[0]?.after).toEqual(ALL);
    expect((await snapshots(page))[0].before).toEqual(["evidence-status", "evidence-title"]);

    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await snapshots(page))[1]?.after)
      .toEqual(["evidence-status", "evidence-title"]);
    await expect.poll(() => namesLeft(page)).toBe(0);
    expect(errors).toEqual([]);
  });
});

// Shared element de las fotos del detalle: la miniatura crece hasta ser el
// visor a pantalla completa y, al cerrar, vuelve a la miniatura de la foto
// que se ve (pudo cambiar con las flechas). Antes el visor aparecía de golpe.
test.describe("Hallazgos: la foto crece hasta el visor", () => {
  const photoNames = (names: string[] | undefined) =>
    names?.filter((name) => name.startsWith("evidence-photo"));

  test("abre desde su miniatura y al cerrar vuelve a la de la foto que se ve", async ({ page }) => {
    const errors = trackPageErrors(page);
    await recordSharedNames(page);
    await openList(page);
    await viewDetails(page, 9003);
    const detail = page.getByRole("dialog", { name: "Hallazgo #9003" });
    await expect(detail).toBeVisible();
    // Los nombres que deja el detalle abierto no cuentan.
    await expect.poll(async () => (await snapshots(page)).at(-1)?.after).toBeDefined();
    const opened = (await snapshots(page)).length;
    const namesBefore = await namesLeft(page);

    // Tres fotos: la de la solución es la tercera (#2).
    await detail
      .getByRole("button", { name: /^Foto de la solución #9003 .*\. Ver en grande$/ })
      .click();
    const viewer = page.getByRole("dialog", { name: "Foto de la solución" });
    await expect(viewer).toContainText("3 de 3");
    await expect
      .poll(async () => photoNames((await snapshots(page))[opened]?.after))
      .toEqual(["evidence-photo#visor"]);
    expect(photoNames((await snapshots(page))[opened].before)).toEqual(["evidence-photo#2"]);

    // Con las flechas cambia en el visor, sin viajar (el título es el de la
    // foto que se ve).
    await viewer.getByRole("button", { name: "Foto anterior" }).click();
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toContainText("2 de 3");
    expect(await snapshots(page)).toHaveLength(opened + 1);

    // Al cerrar vuelve a la miniatura de la foto que se veía (#1).
    await page.getByRole("button", { name: "Cerrar imagen" }).click();
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toHaveCount(0);
    await expect
      .poll(async () => photoNames((await snapshots(page))[opened + 1]?.after))
      .toEqual(["evidence-photo#1"]);
    expect(photoNames((await snapshots(page))[opened + 1].before)).toEqual([
      "evidence-photo#visor",
    ]);
    // Terminada, ninguna foto queda con nombre.
    await expect.poll(() => namesLeft(page)).toBe(namesBefore);
    await expect(detail).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("con 'reducir movimiento' el visor abre y cierra como antes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordSharedNames(page);
    await openList(page);
    await viewDetails(page, 9003);
    const detail = page.getByRole("dialog", { name: "Hallazgo #9003" });
    await detail
      .getByRole("button", { name: /^Foto de la solución #9003 .*\. Ver en grande$/ })
      .click();
    await expect(page.getByRole("dialog", { name: "Foto de la solución" })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar imagen" }).click();
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toHaveCount(0);
    expect(await snapshots(page)).toEqual([]);
  });
});

// Scroll snap en el visor: con varias fotos se pasa de una a otra deslizando
// (antes solo con las flechas) y siempre se detiene en una foto completa.
test.describe("Hallazgos: el visor de fotos se desliza", () => {
  const strip = (page: Page) => page.locator("[data-photo-strip]");
  // En qué foto está la tira (fracción si quedó a medias).
  const stripAt = (page: Page) =>
    strip(page).evaluate((node: HTMLElement) => node.scrollLeft / node.clientWidth);

  // Desliza con la rueda horizontal y espera a que la tira se detenga (un
  // gesto que llega mientras la anterior aún se acomoda se sumaría a él).
  const swipe = async (page: Page, fraction: number) => {
    await strip(page).evaluate((node) => {
      node.removeAttribute("data-settled");
      node.addEventListener("scrollend", () => node.setAttribute("data-settled", ""), {
        once: true,
      });
    });
    const box = (await strip(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(box.width * fraction, 0);
    await expect(strip(page)).toHaveAttribute("data-settled");
  };

  const openPhoto = async (page: Page, title: string) => {
    await openList(page);
    await viewDetails(page, 9003);
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: new RegExp(`^${title} #9003 .*\\. Ver en grande$`) })
      .click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    // Mientras la foto crece hasta el visor, el gesto no llega a la tira.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );
  };

  test("deslizando cambia de foto y siempre se detiene en una completa", async ({ page }) => {
    const errors = trackPageErrors(page);
    await openPhoto(page, "Foto del hallazgo");
    const viewer = page.getByRole("dialog", { name: /^Foto/ });
    await expect(viewer).toContainText("1 de 3");
    expect(await stripAt(page)).toBe(0);

    // Deslizar más de media foto hacia la izquierda: la siguiente, con su
    // título y contador.
    await swipe(page, 0.6);
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toContainText("2 de 3");
    await expect.poll(() => stripAt(page)).toBe(1);

    // Menos de media foto: vuelve a la misma, nunca queda a medias.
    await swipe(page, 1 / 3);
    await expect.poll(() => stripAt(page)).toBe(1);
    await expect(viewer).toContainText("2 de 3");

    // Hacia la derecha: la anterior.
    await swipe(page, -0.6);
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toContainText("1 de 3");
    await expect.poll(() => stripAt(page)).toBe(0);

    // Pasar de la última no arrastra la página de atrás.
    expect(await strip(page).evaluate((node) => getComputedStyle(node).overscrollBehaviorX)).toBe(
      "contain",
    );
    // Solo la foto a la vista es accesible; las demás esperan fuera.
    await expect(viewer.getByRole("img")).toHaveCount(1);
    await expect(viewer.getByRole("img")).toHaveAccessibleName(/^Foto del hallazgo #9003/);
    expect(errors).toEqual([]);
  });

  test("abre directo en la foto elegida y las flechas desplazan la tira", async ({ page }) => {
    await page.addInitScript(() => {
      const calls: (ScrollBehavior | undefined)[] = [];
      (window as unknown as { __stripScrolls: typeof calls }).__stripScrolls = calls;
      const { scrollTo } = Element.prototype as {
        scrollTo: Element["scrollTo"] & ThisType<Element>;
      };
      Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
        if (this.matches("[data-photo-strip]"))
          calls.push((args[0] as ScrollToOptions | undefined)?.behavior);
        return (scrollTo as (...a: unknown[]) => void).apply(this, args);
      } as Element["scrollTo"];
    });
    const behaviors = (page: Page) =>
      page.evaluate(() => (window as unknown as { __stripScrolls: string[] }).__stripScrolls);

    await openPhoto(page, "Foto de la solución");
    // Ya está en la tercera al abrir: sin recorrer las anteriores.
    expect(await stripAt(page)).toBe(2);
    expect(await behaviors(page)).toEqual([]);

    // Las flechas (y el teclado) desplazan la tira con suavidad; da la vuelta.
    await page.getByRole("button", { name: "Foto siguiente" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toContainText("1 de 3");
    await expect.poll(() => stripAt(page)).toBe(0);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toContainText("2 de 3");
    await expect.poll(() => stripAt(page)).toBe(1);
    expect(await behaviors(page)).toEqual(["smooth", "smooth"]);
  });

  test("con 'reducir movimiento' las flechas cambian de foto sin desplazarse", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPhoto(page, "Foto del hallazgo");
    await page.getByRole("button", { name: "Foto siguiente" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toContainText("2 de 3");
    // Instantáneo: ya está en su lugar al cambiar el título.
    expect(await stripAt(page)).toBe(1);
  });
});

// Visor de fotos en escritorio: a la derecha, los datos de la foto que se ve
// (antes todo era negro a los lados) y zoom con lupa: clic sobre la foto, la
// rueda, los botones o + y -; ampliada, la foto sigue al cursor.
test.describe("Hallazgos: visor con detalles y zoom", () => {
  // Foto vertical (600×1200): en una pantalla ancha deja franjas a los lados.
  const TALL_PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1200"><rect width="600" height="1200" fill="#888"/></svg>`;
  const CLOSED = EVIDENCES.map((item) =>
    item.id === 9003 ? { ...item, descriptionSolution: "E2E se colocó la guarda" } : item,
  );

  const openViewer = async (page: Page, title: string) => {
    await openList(page, { data: CLOSED });
    await page.route("**/static/images/**", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: TALL_PHOTO }),
    );
    await viewDetails(page, 9003);
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: new RegExp(`^${title} #9003 .*\\. Ver en grande$`) })
      .click();
    const viewer = page.getByRole("dialog", { name: /^Foto/ });
    await expect(viewer).toBeVisible();
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );
    return viewer;
  };

  const slide = (page: Page) => page.locator("[data-photo-slide]:not([inert])");
  const photoLoaded = (page: Page) =>
    expect
      .poll(() =>
        slide(page)
          .locator("img")
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);
  const transformOf = (page: Page) =>
    slide(page)
      .locator("img")
      .evaluate((img) => new DOMMatrix(getComputedStyle(img).transform).a);
  const zoomLabel = (page: Page) => page.locator("[data-photo-zoom]");

  test("los datos de cada foto van a la derecha y se pueden ocultar", async ({ page }) => {
    const errors = trackPageErrors(page);
    const viewer = await openViewer(page, "Foto de la solución");
    const details = viewer.getByRole("complementary", { name: "Detalles del hallazgo" });
    await expect(details).toBeVisible();
    await expect(details).toContainText("Hallazgo #9003 · Planta E2E");
    await expect(details).toContainText("Condición insegura");
    // La etapa de la foto: quién la cerró y cómo se resolvió.
    const stage = details.getByRole("region", { name: "Esta foto" });
    await expect(stage.getByRole("heading", { name: "Cerrado" })).toBeVisible();
    await expect(stage).toContainText("E2E Quien cerró");
    await expect(stage).toContainText("Cómo se resolvió");
    await expect(stage).toContainText("E2E se colocó la guarda");
    await expect(details).toContainText("E2E Supervisor");
    // La foto ocupa el resto, sin quedar debajo del panel.
    const strip = (await page.locator("[data-photo-strip]").boundingBox())!;
    const panel = (await details.boundingBox())!;
    expect(strip.x + strip.width).toBeLessThanOrEqual(panel.x + 1);
    expect(panel.width).toBe(360);

    // Otra foto: el panel cambia a su etapa.
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toBeVisible();
    await expect(stage.getByRole("heading", { name: "Reportado" })).toBeVisible();
    await expect(stage).toContainText("E2E Autor");
    await expect(stage).toContainText("Lo que se observó");
    await expect(stage).toContainText("E2E descripción del hallazgo");
    await page.keyboard.press("ArrowRight");
    await expect(stage.getByRole("heading", { name: "En progreso" })).toBeVisible();
    await expect(stage).toContainText("E2E Quien inició");

    // Se oculta para ver la foto más grande, y sigue en la misma foto.
    const toggle = viewer.getByRole("button", { name: "Detalles del hallazgo" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(details).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toContainText("2 de 3");
    await expect
      .poll(() =>
        page
          .locator("[data-photo-strip]")
          .evaluate((node: HTMLElement) => node.scrollLeft / node.clientWidth),
      )
      .toBe(1);
    await toggle.click();
    await expect(details).toBeVisible();

    // En pantallas angostas no hay panel: la foto ocupa todo.
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(details).toHaveCount(0);
    await expect(toggle).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("la lupa amplía con clic donde se apunta y Escape la regresa", async ({ page }) => {
    const errors = trackPageErrors(page);
    const viewer = await openViewer(page, "Foto del hallazgo");
    await photoLoaded(page);
    const box = (await slide(page).boundingBox())!;
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cursor = () => slide(page).evaluate((node) => getComputedStyle(node).cursor);
    // Franja negra a la izquierda de la foto, lejos de la flecha y del título.
    const band = { x: box.x + 120, y: box.y + 200 };

    // En la franja negra no hay lupa; sobre la foto, sí.
    await page.mouse.move(band.x, band.y);
    expect(await cursor()).not.toBe("zoom-in");
    await page.mouse.move(center.x, center.y);
    await expect.poll(cursor).toBe("zoom-in");
    // Clic en la franja: no amplía.
    await page.mouse.click(band.x, band.y);
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toBeVisible();
    await expect(zoomLabel(page)).toHaveText("100 %");

    // Clic sobre la foto: 250 %, centrado en ese punto.
    const aim = { x: center.x + 60, y: center.y - 200 };
    await page.mouse.click(aim.x, aim.y);
    await expect(zoomLabel(page)).toHaveText("250 %");
    await expect.poll(() => transformOf(page)).toBe(2.5);
    await expect.poll(cursor).toBe("zoom-out");
    const origin = () =>
      slide(page)
        .locator("img")
        .evaluate((img) => getComputedStyle(img).transformOrigin);
    expect(await origin()).toBe(`${aim.x - box.x}px ${aim.y - box.y}px`);
    // Ampliada, deslizar de lado no cambia de foto.
    await expect(page.locator("[data-photo-strip]")).toHaveCSS("overflow-x", "hidden");
    // La foto sigue al cursor.
    await page.mouse.move(center.x - 40, center.y + 100);
    expect(await origin()).toBe(`${center.x - 40 - box.x}px ${center.y + 100 - box.y}px`);

    // Escape primero la regresa; el visor sigue abierto.
    await page.keyboard.press("Escape");
    await expect(zoomLabel(page)).toHaveText("100 %");
    await expect.poll(() => transformOf(page)).toBe(1);
    await expect(viewer).toBeVisible();

    // Otro clic amplía y otro la regresa.
    await page.mouse.click(center.x, center.y);
    await expect(zoomLabel(page)).toHaveText("250 %");
    await page.mouse.click(center.x, center.y);
    await expect(zoomLabel(page)).toHaveText("100 %");

    // Cambiar de foto la deja completa.
    await page.mouse.click(center.x, center.y);
    await expect(zoomLabel(page)).toHaveText("250 %");
    await page.getByRole("button", { name: "Foto siguiente" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del progreso" })).toBeVisible();
    await expect(zoomLabel(page)).toHaveText("100 %");

    // Escape sin zoom cierra el visor.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("la rueda, los botones y el teclado acercan y alejan", async ({ page }) => {
    const viewer = await openViewer(page, "Foto del hallazgo");
    await photoLoaded(page);
    const box = (await slide(page).boundingBox())!;
    const zoomOut = viewer.getByRole("button", { name: "Alejar" });
    const zoomIn = viewer.getByRole("button", { name: "Acercar" });
    await expect(zoomOut).toBeDisabled();

    // Rueda sobre la foto: acerca; hacia abajo, aleja hasta completa.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => transformOf(page)).toBeGreaterThan(1.3);
    await page.mouse.wheel(0, 2000);
    await expect(zoomLabel(page)).toHaveText("100 %");
    // Rueda sobre la franja negra (sin zoom): no hace nada.
    await page.mouse.move(box.x + 120, box.y + 200);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(200);
    await expect(zoomLabel(page)).toHaveText("100 %");

    // Botones.
    await zoomIn.click();
    await expect(zoomLabel(page)).toHaveText("150 %");
    await zoomIn.click();
    await expect(zoomLabel(page)).toHaveText("225 %");
    await zoomOut.click();
    await expect(zoomLabel(page)).toHaveText("150 %");
    // El porcentaje regresa a la foto completa.
    await zoomLabel(page).click();
    await expect(zoomLabel(page)).toHaveText("100 %");

    // Teclado: + y - , 0 la deja completa.
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    await expect(zoomLabel(page)).toHaveText("225 %");
    await page.keyboard.press("-");
    await expect(zoomLabel(page)).toHaveText("150 %");
    await page.keyboard.press("0");
    await expect(zoomLabel(page)).toHaveText("100 %");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press("+");
    await expect(zoomLabel(page)).toHaveText("500 %");
    await expect(zoomIn).toBeDisabled();
  });
});

// Rubber banding: en celular, jalar la lista hacia abajo desde arriba la
// actualiza (instalada como app no existe el gesto del navegador; en el
// navegador recargaba la página completa). El contenido baja con resistencia
// y regresa al soltar.
test.describe("Hallazgos en celular: jalar para actualizar", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const content = (page: Page) => page.locator("[data-pull-content]");
  const indicator = (page: Page) => page.locator("[data-pull-indicator]");
  const offsetOf = (page: Page) =>
    content(page).evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).f);

  /** Consultas de la lista hechas desde ahora. */
  const countListRequests = (page: Page) => {
    const counter = { count: 0 };
    page.on("request", (request) => {
      if (
        request.method() === "GET" &&
        new URL(request.url()).pathname.endsWith("/api/v1/evidences")
      )
        counter.count += 1;
    });
    return counter;
  };

  /**
   * Dedo real (CDP): baja `dy` px (y se mueve `dx` de lado) en pasos, y si
   * `release`, lo levanta.
   */
  const drag = async (page: Page, { dx = 0, dy }: { dx?: number; dy: number }) => {
    const cdp = await page.context().newCDPSession(page);
    const x = 195;
    const y = 300;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", px: number, py: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }],
      });
    await touch("touchStart", x, y);
    const steps = 12;
    for (let step = 1; step <= steps; step += 1)
      await touch("touchMove", x + (dx * step) / steps, y + (dy * step) / steps);
    return { release: () => touch("touchEnd", x + dx, y + dy) };
  };

  const openAtTop = async (page: Page) => {
    await openList(page);
    await expect(page.getByRole("listitem", { name: "Hallazgo 9001" })).toBeVisible();
    // Sin animaciones de entrada pendientes (el contenido no se mueve solo).
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );
  };

  test("jalar más del umbral baja con resistencia, avisa y actualiza al soltar", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await openAtTop(page);
    const requests = countListRequests(page);

    // Con resistencia: el dedo baja 220 px y el contenido bastante menos.
    const finger = await drag(page, { dy: 220 });
    const pulled = await offsetOf(page);
    expect(pulled).toBeGreaterThan(64);
    expect(pulled).toBeLessThan(120);
    await expect(indicator(page)).toHaveText("Suelta para actualizar");
    await expect(indicator(page)).toHaveAttribute("data-pull-indicator", "release");
    expect(requests.count).toBe(0);

    await finger.release();
    // Una sola consulta de la lista (la misma del botón Actualizar).
    await expect.poll(() => requests.count).toBe(1);
    await expect(indicator(page)).toHaveAttribute("data-pull-indicator", "idle");
    // Regresa a su lugar y sin transform (nada cambia para lo de dentro).
    await expect.poll(() => offsetOf(page)).toBe(0);
    await expect(content(page)).toHaveCSS("transform", "none");
    await expect(page.getByRole("listitem", { name: "Hallazgo 9001" })).toBeVisible();
    expect(requests.count).toBe(1);
    expect(errors).toEqual([]);
  });

  test("un jalón corto regresa sin actualizar", async ({ page }) => {
    await openAtTop(page);
    const requests = countListRequests(page);
    const finger = await drag(page, { dy: 60 });
    expect(await offsetOf(page)).toBeGreaterThan(0);
    await expect(indicator(page)).toHaveText("Jala para actualizar");
    await finger.release();
    await expect.poll(() => offsetOf(page)).toBe(0);
    await expect(indicator(page)).toHaveAttribute("data-pull-indicator", "idle");
    await page.waitForTimeout(400);
    expect(requests.count).toBe(0);
  });

  test("deslizar de lado o empezar más abajo no es jalar", async ({ page }) => {
    await openAtTop(page);
    const requests = countListRequests(page);

    // De lado (p. ej. los filtros): no baja nada.
    // (Hacia la izquierda y dentro de la pantalla: hacia la derecha, el
    // navegador de prueba lo toma como "atrás".)
    let finger = await drag(page, { dx: -150, dy: 50 });
    expect(await offsetOf(page)).toBe(0);
    await finger.release();

    // Con la lista desplazada, bajar el dedo es desplazarse hacia arriba.
    await page.locator("main").evaluate((main) => main.scrollTo(0, 300));
    finger = await drag(page, { dy: 220 });
    expect(await offsetOf(page)).toBe(0);
    await finger.release();
    await page.waitForTimeout(400);
    expect(requests.count).toBe(0);
  });

  test("con 'reducir movimiento' el contenido no baja; el aviso y la actualización sí", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openAtTop(page);
    const requests = countListRequests(page);
    const finger = await drag(page, { dy: 220 });
    expect(await offsetOf(page)).toBe(0);
    await expect(indicator(page)).toHaveText("Suelta para actualizar");
    await finger.release();
    await expect.poll(() => requests.count).toBe(1);
  });
});

// Doherty: el comentario aparece al instante en la conversación ("Enviando…")
// y el campo queda libre; antes no se veía nada hasta que respondía la API.
test.describe("Hallazgos: comentarios al instante", () => {
  const sentComment = {
    id: 2,
    comment: "E2E comentario rápido",
    user: { name: "Usuario pruebas e2e" },
    createdAt: new Date().toISOString(),
  };

  const openComments = async (page: Page) => {
    await openList(page);
    await (await openActions(page, 9001)).getByRole("menuitem", { name: "Ver detalle" }).click();
    const dialog = page.getByRole("dialog", { name: "Hallazgo #9001" });
    await expect(dialog.getByText("E2E comentario previo")).toBeVisible();
    return dialog;
  };

  test("se ve enviándose de inmediato y se confirma al responder la API", async ({ page }) => {
    const errors = trackPageErrors(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/v1/evidences/add/comment/9001", async (route) => {
      await held;
      await route.fulfill({
        status: 201,
        json: { comments: [...EVIDENCES[0].comments, sentComment] },
      });
    });
    const dialog = await openComments(page);
    const field = dialog.getByLabel("Agregar comentario");

    await field.fill("E2E comentario rápido");
    await dialog.getByRole("button", { name: "Comentar" }).click();
    // Sin respuesta todavía: ya está en la conversación, atenuado.
    const comments = dialog.getByRole("list", { name: "Comentarios" });
    const pending = comments.getByRole("listitem").last();
    await expect(pending).toContainText("E2E comentario rápido");
    await expect(pending).toContainText("Enviando…");
    await expect(pending).toContainText("Usuario pruebas e2e");
    await expect(pending).toHaveCSS("opacity", "0.6");
    // El campo queda libre para el siguiente.
    await expect(field).toHaveValue("");
    await expect(field).toBeEnabled();

    release();
    await expect(toast(page, "Comentario agregado correctamente")).toBeVisible();
    await expect(comments.getByText("Enviando…")).toHaveCount(0);
    await expect(comments.getByRole("listitem")).toHaveCount(2);
    await expect(comments.getByRole("listitem").last()).toHaveCSS("opacity", "1");
    expect(errors).toEqual([]);
  });

  test("si no se pudo enviar, se quita y el texto vuelve al campo", async ({ page }) => {
    await page.route("**/api/v1/evidences/add/comment/9001", (route) =>
      route.fulfill({
        status: 500,
        json: {
          statusCode: 500,
          code: "INTERNAL_ERROR",
          message: "Error interno",
          error: "Internal Server Error",
        },
      }),
    );
    const dialog = await openComments(page);
    const field = dialog.getByLabel("Agregar comentario");
    await field.fill("E2E comentario rápido");
    await field.press("Control+Enter");

    await expect(field).toHaveValue("E2E comentario rápido");
    const comments = dialog.getByRole("list", { name: "Comentarios" });
    await expect(comments.getByText("Enviando…")).toHaveCount(0);
    await expect(comments.getByRole("listitem")).toHaveCount(1);
  });
});

// Anticipation: la primera vez en pantalla táctil, la tira del visor se asoma
// hacia la foto vecina y regresa (deja ver que se puede deslizar).
test.describe("Hallazgos: el visor sugiere deslizar", () => {
  /** Anota cada animación "photo-peek": a dónde se asoma y la animación. */
  const trackPeeks = (page: Page) =>
    page.addInitScript(() => {
      const peeks: { offset: string; animation: Animation }[] = [];
      (window as unknown as { __peeks: typeof peeks }).__peeks = peeks;
      const { animate } = Element.prototype as {
        animate: Element["animate"] & ThisType<Element>;
      };
      Element.prototype.animate = function (
        this: Element,
        keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
        options?: number | KeyframeAnimationOptions,
      ) {
        const animation = animate.call(this, keyframes, options);
        if (typeof options === "object" && options.id === "photo-peek")
          peeks.push({
            offset: String((keyframes as Keyframe[])[1]?.transform),
            animation,
          });
        return animation;
      };
    });
  const peeks = (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __peeks: { offset: string }[] }).__peeks.map(({ offset }) => offset),
    );

  const openPhoto = async (page: Page, title: string) => {
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: new RegExp(`^${title} #9003 .*\\. Ver en grande$`) })
      .click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
  };
  const closePhoto = async (page: Page) => {
    await page.getByRole("button", { name: "Cerrar imagen" }).click();
    await expect(page.getByRole("dialog", { name: /^Foto/ })).toHaveCount(0);
  };

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("se asoma una sola vez, hacia la siguiente foto (o la anterior en la última)", async ({
      page,
    }) => {
      const errors = trackPageErrors(page);
      await trackPeeks(page);
      await openList(page);
      // En celular, tocar la tarjeta abre el detalle.
      await page
        .getByRole("listitem", { name: "Hallazgo 9003" })
        .getByText("E2E Tipo")
        .first()
        .click();

      // En la última foto, hacia la anterior; cada foto de la tira se mueve.
      await openPhoto(page, "Foto de la solución");
      await expect.poll(() => peeks(page)).toEqual(Array(3).fill("translateX(40px)"));
      expect(await page.evaluate(() => localStorage.getItem("hallazgos:visor-fotos-asomo"))).toBe(
        "1",
      );
      // Regresa a su lugar.
      await expect
        .poll(() =>
          page
            .locator("[data-photo-slide]")
            .first()
            .evaluate((slide) => slide.getAnimations().length),
        )
        .toBe(0);
      await closePhoto(page);

      // Ya visto: no se repite.
      await openPhoto(page, "Foto del hallazgo");
      await page.waitForTimeout(800);
      expect(await peeks(page)).toHaveLength(3);
      expect(errors).toEqual([]);
    });

    test("en la primera foto se asoma la siguiente y tocarla lo detiene", async ({ page }) => {
      await trackPeeks(page);
      await openList(page);
      // En celular, tocar la tarjeta abre el detalle.
      await page
        .getByRole("listitem", { name: "Hallazgo 9003" })
        .getByText("E2E Tipo")
        .first()
        .click();
      await openPhoto(page, "Foto del hallazgo");
      await expect.poll(() => peeks(page)).toEqual(Array(3).fill("translateX(-40px)"));

      // Si ya empezó a deslizar, el asomo se detiene.
      await page.locator("[data-photo-strip]").dispatchEvent("touchstart");
      expect(
        await page.evaluate(() =>
          (window as unknown as { __peeks: { animation: Animation }[] }).__peeks.map(
            ({ animation }) => animation.playState,
          ),
        ),
      ).toEqual(["idle", "idle", "idle"]);
    });

    test("con 'reducir movimiento' no se asoma", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await trackPeeks(page);
      await openList(page);
      // En celular, tocar la tarjeta abre el detalle.
      await page
        .getByRole("listitem", { name: "Hallazgo 9003" })
        .getByText("E2E Tipo")
        .first()
        .click();
      await openPhoto(page, "Foto del hallazgo");
      await page.waitForTimeout(800);
      expect(await peeks(page)).toEqual([]);
    });
  });

  test("con mouse no se asoma (hay flechas)", async ({ page }) => {
    await trackPeeks(page);
    await openList(page);
    await viewDetails(page, 9003);
    await openPhoto(page, "Foto del hallazgo");
    await page.waitForTimeout(800);
    expect(await peeks(page)).toEqual([]);
  });
});

// Fling en el visor: lanzar la foto hacia arriba o abajo lo cierra (antes
// solo la X, Esc o "atrás"). Lento y corto, regresa a su lugar.
test.describe("Hallazgos: lanzar la foto cierra el visor", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  interface FlingRecord {
    from: string;
    to: string;
    duration: number;
  }

  /** Anota las animaciones del gesto sobre la tira (primer y último cuadro). */
  const trackFlings = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __flings: FlingRecord[] };
      w.__flings = [];
      const { animate } = Element.prototype as {
        animate: Element["animate"] & ThisType<Element>;
      };
      Element.prototype.animate = function (this: Element, keyframes, options) {
        if (
          typeof options === "object" &&
          options.id === "fling" &&
          this.matches("[data-photo-strip]") &&
          Array.isArray(keyframes)
        ) {
          w.__flings.push({
            from: String(keyframes[0].transform),
            to: String(keyframes.at(-1)!.transform),
            duration: Number(options.duration),
          });
        }
        return animate.call(this, keyframes, options);
      };
    });
  const flings = (page: Page) =>
    page.evaluate(() => (window as unknown as { __flings: FlingRecord[] }).__flings);

  const openPhoto = async (page: Page) => {
    await openList(page);
    // En celular, tocar la tarjeta abre el detalle.
    await page
      .getByRole("listitem", { name: "Hallazgo 9003" })
      .getByText("E2E Tipo")
      .first()
      .click();
    await page
      .getByRole("dialog", { name: "Hallazgo #9003" })
      .getByRole("button", { name: /^Foto del hallazgo #9003 .*\. Ver en grande$/ })
      .click();
    await expect(page.getByRole("dialog", { name: "Foto del hallazgo" })).toBeVisible();
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );
  };
  const viewer = (page: Page) => page.getByRole("dialog", { name: "Foto del hallazgo" });

  for (const [direction, dy] of [
    ["abajo", 120],
    ["arriba", -120],
  ] as const) {
    test(`lanzada hacia ${direction} sale a la velocidad del gesto y cierra`, async ({ page }) => {
      const errors = trackPageErrors(page);
      await trackFlings(page);
      await openPhoto(page);
      await touchDrag(page, { x: 195, y: 420 }, { x: 198, y: 420 + dy }, { frameMs: 16 });

      await expect(viewer(page)).toHaveCount(0);
      const [exit] = await flings(page);
      // Parte de donde la soltó el dedo y sigue en esa dirección.
      expect(exit.from).toMatch(new RegExp(`^translateY\\(${dy > 0 ? "" : "-"}\\d+px\\)$`));
      expect(exit.to).toBe(`translateY(${dy > 0 ? "" : "-"}844px)`);
      expect(exit.duration).toBeLessThanOrEqual(260);
      expect(errors).toEqual([]);
    });
  }

  test("arrastrada lento y poco, regresa a su lugar", async ({ page }) => {
    await trackFlings(page);
    await openPhoto(page);
    await touchDrag(page, { x: 195, y: 420 }, { x: 198, y: 520 }, { stepMs: 60, holdMs: 200 });

    await expect
      .poll(() => flings(page))
      .toEqual([{ from: "translateY(100px)", to: "none", duration: 120 }]);
    await expect(viewer(page)).toBeVisible();
    await expect
      .poll(() =>
        page.locator("[data-photo-strip]").evaluate((node) => getComputedStyle(node).transform),
      )
      .toBe("none");
  });

  test("deslizar de lado no lo cierra (es pasar de foto)", async ({ page }) => {
    await trackFlings(page);
    await openPhoto(page);
    await touchDrag(page, { x: 300, y: 420 }, { x: 80, y: 430 });
    await page.waitForTimeout(500);
    // Sigue abierto, en esta foto o en la siguiente (con inercia puede pasar).
    await expect(page.getByRole("dialog", { name: /^Foto del (hallazgo|progreso)/ })).toBeVisible();
    expect(await flings(page)).toEqual([]);
  });

  test("con 'reducir movimiento' el mismo gesto cierra sin animar", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trackFlings(page);
    await openPhoto(page);
    await touchDrag(page, { x: 195, y: 420 }, { x: 198, y: 540 }, { frameMs: 16 });
    await expect(viewer(page)).toHaveCount(0);
    expect(await flings(page)).toEqual([]);
  });
});

// Menú de acciones: orden por flujo, color solo para el siguiente paso y lo
// irreversible (antes un color distinto por opción, una cámara para cerrar y
// un bote de basura para cancelar, que no borra).
test.describe("Hallazgos: menú de acciones", () => {
  const items = (menu: Locator) => menu.getByRole("menuitem").allInnerTexts();

  test("ordena por flujo, destaca el siguiente paso y deja cancelar aparte, en rojo", async ({
    page,
  }) => {
    await openList(page);
    const menu = await openActions(page, 9001);
    await expect(menu).toHaveAccessibleName("Acciones del hallazgo 9001");
    // A qué hallazgo afecta, sin ser una opción.
    await expect(menu.getByText("Hallazgo #9001 · Abierto")).toBeVisible();
    expect(await items(menu)).toEqual([
      "Iniciar proceso",
      "Reasignar responsables",
      "Ver detalle",
      "Cancelar hallazgo",
    ]);
    // Tres secciones: flujo · consulta · irreversible.
    await expect(menu.getByRole("separator")).toHaveCount(2);
    // El foco empieza en el siguiente paso.
    await expect(menu.getByRole("menuitem", { name: "Iniciar proceso" })).toBeFocused();

    const start = menu.getByRole("menuitem", { name: "Iniciar proceso" });
    const reassign = menu.getByRole("menuitem", { name: "Reasignar responsables" });
    const cancel = menu.getByRole("menuitem", { name: "Cancelar hallazgo" });
    await expect(start).toHaveAttribute("data-emphasis", "next-step");
    await expect(cancel).toHaveAttribute("data-emphasis", "destructive");
    await expect(reassign).not.toHaveAttribute("data-emphasis");

    const color = (item: Locator, part: string) =>
      item
        .locator(part)
        .first()
        .evaluate((node) => getComputedStyle(node).color);
    // Íconos neutros salvo el siguiente paso; cancelar, ícono y texto en rojo.
    expect(await color(start, ".MuiListItemIcon-root")).not.toBe(
      await color(reassign, ".MuiListItemIcon-root"),
    );
    expect(await color(cancel, ".MuiListItemIcon-root")).toBe(
      await color(cancel, ".MuiListItemText-root span"),
    );
    expect(await color(cancel, ".MuiListItemText-root span")).not.toBe(
      await color(reassign, ".MuiListItemText-root span"),
    );
  });

  test("un supervisor asignado ve iniciar y cerrar, y no cancelar", async ({ page }) => {
    await openList(page, { asSupervisor: true });
    const menu = await openActions(page, 9001);
    expect(await items(menu)).toEqual([
      "Iniciar proceso",
      "Cerrar hallazgo",
      "Reasignar responsables",
      "Ver detalle",
    ]);
    await expect(menu.getByRole("separator")).toHaveCount(1);
  });

  test("ver detalle desde el menú abre el detalle", async ({ page }) => {
    await openList(page);
    await (await openActions(page, 9001)).getByRole("menuitem", { name: "Ver detalle" }).click();
    await expect(page.getByRole("dialog", { name: "Hallazgo #9001" })).toBeVisible();
  });

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("el siguiente paso es el botón de la tarjeta y no se repite en el menú", async ({
      page,
    }) => {
      await openList(page, { asSupervisor: true });
      const card = page.getByRole("listitem", { name: "Hallazgo 9001" });
      await expect(card.getByRole("button", { name: "Iniciar" })).toBeVisible();
      await card.getByRole("button", { name: "Más acciones del hallazgo 9001" }).click();
      const menu = page.getByRole("menu");
      expect(await items(menu)).toEqual([
        "Cerrar hallazgo",
        "Reasignar responsables",
        "Ver detalle",
      ]);
      // Sin repetir el botón, ninguna opción se destaca.
      await expect(menu.locator("[data-emphasis=next-step]")).toHaveCount(0);
    });
  });
});

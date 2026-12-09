import type { Page } from "@playwright/test";

import { captureWrites, mockGet } from "./support/api";
import { expect, test } from "./support/fixtures";
import { openFilters, pickOption, toast, trackPageErrors } from "./support/ui";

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
  // ámbar, azul, verde y gris; el chip lleva texto blanco.
  test("cada estatus con su color en la tabla y un círculo en el filtro", async ({ page }) => {
    await openList(page);
    const expected: [number, string, string][] = [
      [9001, "Abierto", "rgb(180, 83, 9)"],
      [9002, "En progreso", "rgb(29, 78, 216)"],
      [9003, "Cerrado", "rgb(21, 128, 61)"],
      [9004, "Cancelado", "rgb(107, 114, 128)"],
    ];
    for (const [id, status, color] of expected) {
      const chip = rowOf(page, id).locator(".MuiChip-root").filter({ hasText: status });
      await expect(chip).toHaveCSS("background-color", color);
      await expect(chip).toHaveCSS("color", "rgb(255, 255, 255)");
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
    await (await openActions(page, 9001)).getByRole("menuitem", { name: "Ver detalles" }).click();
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
    await (await openActions(page, 9002)).getByRole("menuitem", { name: "Ver detalles" }).click();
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
    await expect(solution.getByText("Cargando foto…")).toHaveCount(0);

    // La siguiente no ha llegado: se avisa y no queda la anterior a la vista
    // bajo el título nuevo.
    await page.getByRole("button", { name: "Foto anterior" }).click();
    const progress = page.getByRole("dialog", { name: "Foto del progreso" });
    await expect(progress.getByRole("status")).toHaveText("Cargando foto…");
    await expect(progress.getByRole("img")).toHaveCount(1);
    expect(await loaded(progress)).toBe(false);
    release();
    await expect.poll(() => loaded(progress)).toBe(true);
    await expect(progress.getByText("Cargando foto…")).toHaveCount(0);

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

    await (await openActions(page, 9001)).getByRole("menuitem", { name: "En progreso" }).click();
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
    await expect(toast(page, "Estatus actualizado a En progreso")).toBeVisible();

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
    await expect(toast(page, "Hallazgo cerrado correctamente")).toBeVisible();

    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe("/evidences/solution/9001");
    expect(String(writes[0].body)).toContain("E2E se habló con el equipo");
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
    await expect(toast(page, "Hallazgo cerrado correctamente")).toBeVisible();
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
    const confirm = page.getByRole("dialog", { name: "Confirmar cancelación" });
    await expect(confirm).toContainText("#9002");
    await confirm.getByRole("button", { name: "Volver" }).click();
    expect(writes).toEqual([]);

    await (await openActions(page, 9002)).getByRole("menuitem", { name: "Cancelar" }).click();
    await confirm.getByRole("button", { name: "Cancelar hallazgo" }).click();
    await expect(toast(page, "Hallazgo eliminado correctamente")).toBeVisible();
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

    await expect(rowOf(page, 9101)).toContainText("FR:");
    await expect(rowOf(page, 9101)).not.toContainText("FA:");
    await expect(rowOf(page, 9102)).toContainText("FA:");

    await (await openActions(page, 9101)).getByRole("menuitem", { name: "Ver detalles" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Registro", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Última actualización")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cerrar" }).click();

    await (await openActions(page, 9102)).getByRole("menuitem", { name: "Ver detalles" }).click();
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

  test("la acción principal abre su diálogo a pantalla completa (Iniciar y Cerrar)", async ({
    page,
  }) => {
    await openList(page, { asSupervisor: true });

    // Abierto: la principal es Iniciar; Cerrar queda en "Más acciones".
    await card(page, 9001).getByRole("button", { name: "Iniciar" }).click();
    const start = page.getByRole("dialog", { name: "Iniciar hallazgo #9001" });
    await expect(start).toBeVisible();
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
    expect((await close.boundingBox())?.width).toBe(390);
  });

  test("al cerrar con foto muestra el progreso de subida", async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    // Con la red interceptada el navegador no emite progreso de subida: se
    // simula un 40 % en cada envío con cuerpo (como lo reportaría la red).
    await page.addInitScript(() => {
      const originalSend = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "send")!
        .value as (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) => void;
      const send = (target: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) =>
        originalSend.call(target, body);
      XMLHttpRequest.prototype.send = function (body) {
        send(this, body);
        if (body instanceof FormData) {
          setTimeout(() =>
            this.upload.dispatchEvent(
              new ProgressEvent("progress", {
                lengthComputable: true,
                loaded: 40,
                total: 100,
              }),
            ),
          );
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
    release();
    await expect(toast(page, "Hallazgo cerrado correctamente")).toBeVisible();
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
    await page.getByRole("menuitem", { name: "Ver detalles" }).click();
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
  interface Snapshot {
    before: string[];
    after?: string[];
  }

  /** Anota los nombres de transición en la foto de antes y la de después. */
  const recordSharedNames = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { snapshots: Snapshot[] };
      w.snapshots = [];
      const original = document.startViewTransition?.bind(document);
      if (!original) return;
      const names = () =>
        [...document.querySelectorAll<HTMLElement>("*")]
          .map((element) => getComputedStyle(element).viewTransitionName)
          .filter((name) => name && name !== "none" && name !== "root")
          .sort();
      document.startViewTransition = ((update: () => void) => {
        const snapshot: Snapshot = { before: names() };
        w.snapshots.push(snapshot);
        // El cambio puede ser asíncrono (React Router) o no (flushSync).
        return original(async () => {
          await Promise.resolve(update() as unknown);
          snapshot.after = names();
        });
      }) as typeof document.startViewTransition;
    });

  const snapshots = (page: Page) =>
    page.evaluate(() => (window as unknown as { snapshots: Snapshot[] }).snapshots);

  /** Al terminar la transición no queda ningún elemento con nombre. */
  const namesLeft = (page: Page) =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>("*")].filter((element) => {
          const name = getComputedStyle(element).viewTransitionName;
          return name && name !== "none" && name !== "root";
        }).length,
    );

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
      await page.getByRole("menuitem", { name: "Ver detalles" }).click();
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

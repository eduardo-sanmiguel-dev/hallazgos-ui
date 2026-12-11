import type { Page, Request } from "@playwright/test";

import { expect, test } from "./support/fixtures";
import { openFilters, trackPageErrors } from "./support/ui";

// Orden de las tablas resuelto por la API: referencia "Ordenado por" en la
// barra de filtros, encabezados ordenables, controles del panel (celular) y
// el orden recordado durante la sesión. Solo lecturas: no toca la base.

/** Orden predeterminado de cada listado, como lo resume la barra de filtros. */
const DEFAULTS: Array<[path: string, summary: string]> = [
  ["/hallazgos", "ID · Mayor a menor"],
  ["/areas", "ID · Mayor a menor"],
  ["/zones", "ID · Mayor a menor"],
  ["/processes", "ID · Mayor a menor"],
  ["/main-types", "ID · Mayor a menor"],
  ["/secondary-types", "ID · Mayor a menor"],
  ["/manufacturing-plants", "ID · Mayor a menor"],
  ["/users", "ID · Mayor a menor"],
  ["/employees", "Nombre · A → Z"],
  ["/emergency-teams", "ID · Mayor a menor"],
  ["/equipments", "Nombre · A → Z"],
  ["/epp", "Empleado · A → Z"],
  ["/ics", "Fecha de registro · Más reciente primero"],
  ["/ciael", "Fecha de creación · Más reciente primero"],
  ["/hds", "Nombre · A → Z"],
  ["/extinguisher-inspection", "ID · Mayor a menor"],
  ["/gemba-walk", "Fecha de realización · Más reciente primero"],
  ["/gemba-walk/zones", "ID · Mayor a menor"],
  ["/gemba-walk/observers", "ID · Mayor a menor"],
  ["/gemba-walk/evaluations", "ID · Mayor a menor"],
  ["/gemba-walk/calendar", "Fecha y hora programada · Más antiguo primero"],
];

const sortReference = (page: Page) =>
  page.getByRole("region", { name: "Filtros" }).getByLabel("Orden de los resultados");

/** Espera la consulta de la lista con ese orden y que la API la acepte. */
const listRequest = (page: Page, endpoint: string, orderBy: string, order: string) =>
  page.waitForResponse((response) => {
    const url = new URL(response.request().url());
    return (
      url.pathname.endsWith(`/api/v1/${endpoint}`) &&
      url.searchParams.has("page") &&
      url.searchParams.get("orderBy") === orderBy &&
      url.searchParams.get("order") === order
    );
  });

for (const [path, summary] of DEFAULTS) {
  test(`${path}: muestra por qué está ordenada la lista`, async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto(path);

    const reference = sortReference(page);
    await expect(reference).toContainText("Ordenado por");
    await expect(reference).toContainText(summary);
    await expect(reference).toContainText("(predeterminado)");
    expect(errors).toEqual([]);
  });
}

test("el encabezado ordena en la API y la referencia lo refleja", async ({ page }) => {
  const errors = trackPageErrors(page);
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (/\/api\/v1\/areas\?/.test(request.url())) requests.push(request);
  });
  await page.goto("/areas");
  await expect(sortReference(page)).toContainText("ID · Mayor a menor");

  const byName = listRequest(page, "areas", "name", "asc");
  await page
    .getByRole("columnheader", { name: /^Nombre/ })
    .getByRole("button")
    .click();
  expect((await byName).status()).toBe(200);

  await expect(sortReference(page)).toContainText("Nombre · A → Z");
  await expect(sortReference(page)).not.toContainText("(predeterminado)");
  await expect(page.getByRole("columnheader", { name: /^Nombre/ })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );

  // Segundo clic: dirección contraria.
  const desc = listRequest(page, "areas", "name", "desc");
  await page
    .getByRole("columnheader", { name: /^Nombre/ })
    .getByRole("button")
    .click();
  expect((await desc).status()).toBe(200);
  await expect(sortReference(page)).toContainText("Nombre · Z → A");

  // Restablecer desde la referencia vuelve al predeterminado.
  const reset = listRequest(page, "areas", "id", "desc");
  await sortReference(page).getByRole("img", { name: "Restablecer orden predeterminado" }).click();
  expect((await reset).status()).toBe(200);
  await expect(sortReference(page)).toContainText("(predeterminado)");

  // Cada consulta lleva el orden: nunca se ordena solo en el navegador.
  expect(requests.every((request) => new URL(request.url()).searchParams.has("orderBy"))).toBe(
    true,
  );
  expect(errors).toEqual([]);
});

// Fitts: toda la celda del encabezado ordena, no solo el texto (antes un
// blanco de ~19 px de alto dentro de una celda de ~56). Las dos formas de
// armar encabezados: TableDefaultServer (hallazgos) y SortHeaderCell (equipos
// de emergencia).
for (const path of ["/hallazgos", "/emergency-teams"]) {
  test(`${path}: toda la celda del encabezado ordena, hasta sus esquinas`, async ({ page }) => {
    await page.goto(path);
    await expect(sortReference(page)).toContainText("Ordenado por");
    const headers = page.getByRole("columnheader").filter({ has: page.getByRole("button") });
    await expect(headers.first()).toBeVisible();
    expect(await headers.count()).toBeGreaterThan(3);

    const checked = await headers.evaluateAll((cells) =>
      cells.map((cell) => {
        const button = cell.querySelector(".MuiTableSortLabel-root");
        const r = cell.getBoundingClientRect();
        // Solo las que se ven completas. La tabla se desplaza a lo ancho
        // dentro de su contenedor: una celda puede caber en la ventana y
        // quedar recortada por él (antes solo se miraba la ventana y fallaba
        // según el ancho de los datos).
        let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
        for (let el = cell.parentElement; el; el = el.parentElement) {
          if (getComputedStyle(el).overflowX === "visible") continue;
          const c = el.getBoundingClientRect();
          view = {
            left: Math.max(view.left, c.left),
            top: Math.max(view.top, c.top),
            right: Math.min(view.right, c.right),
            bottom: Math.min(view.bottom, c.bottom),
          };
        }
        if (r.left < view.left || r.right > view.right || r.bottom > view.bottom) return null;
        const corners = [
          [r.left + 2, r.top + 2],
          [r.right - 2, r.top + 2],
          [r.left + 2, r.bottom - 2],
          [r.right - 2, r.bottom - 2],
        ];
        return corners
          .filter(([x, y]) => !button?.contains(document.elementFromPoint(x, y)))
          .map(([x, y]) => `${cell.textContent} (${Math.round(x)}, ${Math.round(y)})`);
      }),
    );
    const visible = checked.filter((misses) => misses !== null);
    // Que el recorte no deje la prueba sin celdas que revisar.
    expect(visible.length).toBeGreaterThan(3);
    expect(visible.flat()).toEqual([]);
  });
}

test("un clic en la orilla de la celda ordena y el foco marca la celda entera", async ({
  page,
}) => {
  await page.goto("/areas");
  await expect(sortReference(page)).toContainText("ID · Mayor a menor");
  const cell = page.getByRole("columnheader", { name: /^Nombre/ });
  const box = (await cell.boundingBox())!;

  const byName = listRequest(page, "areas", "name", "asc");
  // Esquina inferior derecha: lejos del texto.
  await cell.click({ position: { x: box.width - 4, y: box.height - 4 } });
  expect((await byName).status()).toBe(200);
  await expect(cell).toHaveAttribute("aria-sort", "ascending");

  // Con teclado, el contorno de foco abarca la celda (lo que se pulsa).
  const button = cell.getByRole("button");
  await button.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(button).toBeFocused();
  const ring = await button.evaluate((element) => {
    const after = getComputedStyle(element, "::after");
    const cellBox = element.closest("th")!.getBoundingClientRect();
    return { style: after.outlineStyle, width: after.width, cell: `${cellBox.width}px` };
  });
  expect(ring.style).toBe("solid");
  expect(parseFloat(ring.width)).toBeCloseTo(parseFloat(ring.cell), 0);
});

test("en celular se ordena desde la barra de filtros y se recuerda en la sesión", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/users");
  await openFilters(page);

  const bar = page.getByRole("region", { name: "Filtros" });
  const byEmail = listRequest(page, "users", "email", "asc");
  await bar.getByRole("combobox", { name: "Ordenar por" }).click();
  await page.getByRole("option", { name: "Correo electrónico" }).click();
  expect((await byEmail).status()).toBe(200);

  const desc = listRequest(page, "users", "email", "desc");
  await bar.getByRole("button", { name: "Z → A" }).click();
  expect((await desc).status()).toBe(200);
  await expect(sortReference(page)).toContainText("Correo electrónico · Z → A");

  // Al volver a la pantalla (misma sesión) conserva el orden elegido.
  const again = listRequest(page, "users", "email", "desc");
  await page.reload();
  expect((await again).status()).toBe(200);
  await expect(sortReference(page)).toContainText("Correo electrónico · Z → A");

  await openFilters(page);
  const reset = listRequest(page, "users", "id", "desc");
  await bar.getByRole("button", { name: "Restablecer orden", exact: true }).click();
  expect((await reset).status()).toBe(200);
  await expect(sortReference(page)).toContainText("ID · Mayor a menor");
  expect(errors).toEqual([]);
});

test("hallazgos: el Excel indica que sale en el orden de la lista", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/hallazgos");

  const byPlant = listRequest(page, "evidences", "manufacturingPlant", "asc");
  await page
    .getByRole("columnheader", { name: /^Planta/ })
    .getByRole("button")
    .click();
  expect((await byPlant).status()).toBe(200);

  await page.getByRole("button", { name: "Excel", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Orden de las filas: Planta · A → Z");
  expect(errors).toEqual([]);
});

test("en celular, el chip de orden abre el panel y ahí se cambia columna y dirección", async ({
  page,
}) => {
  const errors = trackPageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/users");
  await page.waitForLoadState("networkidle");

  // Con la barra cerrada, el orden actual es un chip que abre el panel.
  await page.getByTitle(/^Ordenado por .*Clic para cambiar el orden\.$/).click();
  const bar = page.getByRole("region", { name: "Filtros" });
  const field = bar.getByRole("combobox", { name: "Ordenar por" });
  await expect(field).toBeFocused();

  const byEmail = listRequest(page, "users", "email", "asc");
  await field.click();
  await page.getByRole("option", { name: "Correo electrónico" }).click();
  expect((await byEmail).status()).toBe(200);

  const desc = listRequest(page, "users", "email", "desc");
  await bar.getByRole("button", { name: "Z → A" }).click();
  expect((await desc).status()).toBe(200);
  await expect(sortReference(page)).toContainText("Correo electrónico · Z → A");
  expect(errors).toEqual([]);
});

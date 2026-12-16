import type { Page } from "@playwright/test";

import { captureWrites, mockGet } from "./support/api";
import { fakeCamera, showQr, waitForCameraImage } from "./support/camera";
import { expect, test } from "./support/fixtures";
import {
  emphases,
  fillDate,
  pickOption,
  pressAndRelease,
  sessionPlants,
  toast,
  trackEmphasis,
  trackPageErrors,
  vibrations,
  waitForDialogGrow,
} from "./support/ui";

// Inspección de extintores: el equipo se agrega escaneando su QR con la
// cámara (simulada con fakeCamera). Las escrituras se interceptan.

const TEAM_ID = 9501;

const emergencyTeam = (plantId: number, overrides = {}) => ({
  id: TEAM_ID,
  location: "E2E Pasillo norte",
  extinguisherNumber: "E2E-501",
  typeOfExtinguisher: "PQS",
  capacity: 6,
  manufacturingPlant: { id: plantId, name: "Planta" },
  ...overrides,
});

/** Abre el formulario con la cámara viendo `qr` y elige la primera planta. */
const openWithCamera = async (page: Page, qr: string | string[]) => {
  await fakeCamera(page, { qr });
  await page.goto("/extinguisher-inspection/form");
  await expect(page.getByRole("combobox", { name: "Planta" })).toBeVisible();
  const [plant] = await sessionPlants(page);
  await pickOption(page, "Planta", plant.name);
  return plant;
};

const scan = (page: Page) => page.getByRole("button", { name: "Agregar evaluación" }).click();

const saveButton = (page: Page) => page.getByRole("button", { name: "Guardar" });

/** Botones C / NC / NA de un concepto (de la única evaluación en pantalla). */
const concept = (page: Page, label: string) =>
  page.getByRole("group", { name: label, exact: true });

test.describe("Inspección de extintores", () => {
  test("escanea un equipo, registra novedades y crea la inspección (sin guardar)", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    const writes = await captureWrites(page);

    // El QR impreso trae una URL; se toma el número que contiene.
    const plant = await openWithCamera(page, `https://comportarte.example/equipo/${TEAM_ID}`);
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));

    // Sin evaluaciones, Guardar marca lo que falta (antes estaba deshabilitado).
    await saveButton(page).click();
    await expect(page.locator('[data-error-for="evaluations"]')).toHaveText(
      "Agrega al menos una evaluación: escanea el QR del extintor.",
    );
    expect(writes).toEqual([]);
    await scan(page);
    await expect(toast(page, `Equipo #${TEAM_ID} agregado a la inspección`)).toBeVisible();
    await expect(page.getByText("E2E Pasillo norte")).toBeVisible();

    // Lista de verificación: los 10 conceptos inician en "Cumple".
    const card = page.getByRole("region", {
      name: "Evaluación del extintor E2E-501",
    });
    await expect(card.getByText("Sin novedades")).toBeVisible();
    await fillDate(page, "Próxima recarga", "10/05/2099");
    await fillDate(page, "Mantenimiento", "15/06/2099");
    await expect(
      concept(page, "Manómetro").getByRole("button", {
        name: "Cumple",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");

    // Una novedad: un toque (antes, dos listas y "Agregar").
    await concept(page, "Manómetro").getByRole("button", { name: "No cumple" }).click();
    await expect(card.getByText("1 no cumple")).toBeVisible();
    await expect(page.getByText("1 no cumple", { exact: true })).toHaveCount(2);
    // "No cumple" elegido va en rojo sólido para que resalte.
    await expect(concept(page, "Manómetro").getByRole("button", { name: "No cumple" })).toHaveCSS(
      "background-color",
      "rgb(211, 47, 47)",
    );

    // El mismo concepto otra vez cambia el estado.
    await concept(page, "Manómetro").getByRole("button", { name: "No aplica" }).click();
    await expect(card.getByText("1 no aplica")).toBeVisible();
    await expect(card.getByText("Sin novedades")).toBeVisible();

    // Volver a "Cumple" quita la novedad.
    await concept(page, "Sello").getByRole("button", { name: "No cumple" }).click();
    await expect(card.getByText("1 no cumple")).toBeVisible();
    await concept(page, "Sello").getByRole("button", { name: "Cumple", exact: true }).click();
    await expect(card.getByText("Sin novedades")).toBeVisible();

    await page.getByLabel("Observaciones generales").fill("  Etiqueta despegada  ");

    // Escanear el mismo equipo otra vez no lo duplica.
    await scan(page);
    await expect(toast(page, "Ese equipo ya fue agregado en las evaluaciones")).toBeVisible();

    await saveButton(page).click();
    await expect(toast(page, /^Inspección #\d+ registrada$/)).toBeVisible();
    await expect(toast(page, "1 equipo evaluado.")).toBeVisible();
    await expect(page).toHaveURL(/\/extinguisher-inspection$/);

    expect(writes).toEqual([
      {
        method: "POST",
        path: "/extinguisher-inspections",
        body: {
          manufacturingPlantId: plant.id,
          evaluations: [
            {
              location: "E2E Pasillo norte",
              extinguisherNumber: "E2E-501",
              typeOfExtinguisher: "PQS",
              capacity: 6,
              pressureManometer: "NA",
              valve: "C",
              hose: "C",
              cylinder: "C",
              barrette: "C",
              seal: "C",
              cornet: "C",
              access: "C",
              support: "C",
              signaling: "C",
              nextRechargeDate: "2099-05-10",
              maintenanceDate: "2099-06-15",
              observations: "Etiqueta despegada",
            },
          ],
        },
      },
    ]);
    expect(errors).toEqual([]);
  });

  test("rechaza la fecha de recarga pasada y permite quitar la evaluación", async ({ page }) => {
    const writes = await captureWrites(page);
    await fakeCamera(page, { qr: String(TEAM_ID) });
    await page.goto("/extinguisher-inspection/form");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));

    await scan(page);
    await expect(page.getByText("E2E Pasillo norte")).toBeVisible();

    await saveButton(page).click();
    const card = page.getByRole("region", { name: "Evaluación del extintor E2E-501" });
    await expect(card.getByRole("alert")).toContainText("Próxima recarga: elige una fecha.");
    await expect(card.getByRole("alert")).toContainText("Mantenimiento: elige una fecha.");
    await fillDate(page, "Próxima recarga", "01/01/2020");
    await fillDate(page, "Mantenimiento", "15/06/2099");
    await saveButton(page).click();
    await expect(card.getByRole("alert")).toHaveText(
      "Próxima recarga: la fecha no puede ser anterior a hoy.",
    );
    await fillDate(page, "Próxima recarga", "10/05/2099");
    await fillDate(page, "Mantenimiento", "01/01/2020");
    await saveButton(page).click();
    await expect(card.getByRole("alert")).toHaveText(
      "Mantenimiento: la fecha no puede ser anterior a hoy.",
    );
    await page.getByRole("button", { name: "Eliminar evaluación" }).click();
    await expect(page.getByText("E2E Pasillo norte")).toHaveCount(0);
    await saveButton(page).click();
    await expect(page.locator('[data-error-for="evaluations"]')).toHaveText(
      "Agrega al menos una evaluación: escanea el QR del extintor.",
    );
    expect(writes).toEqual([]);
  });

  test("el equipo escaneado se enfatiza y el celular vibra", async ({ page }) => {
    await trackEmphasis(page);
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));

    await scan(page);
    await expect(toast(page, `Equipo #${TEAM_ID} agregado a la inspección`)).toBeVisible();
    // Su tarjeta, una vez y con "pop"; una vibración corta.
    await expect
      .poll(() => emphases(page))
      .toEqual([
        { target: expect.stringMatching(/^evaluacion-/), pop: true, whileEntering: false },
      ]);
    expect(await vibrations(page)).toEqual([40]);
  });

  test("con 'reducir movimiento' el escaneado solo se ilumina, sin crecer", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trackEmphasis(page);
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));

    await scan(page);
    await expect(toast(page, `Equipo #${TEAM_ID} agregado a la inspección`)).toBeVisible();
    await expect
      .poll(() => emphases(page))
      .toEqual([
        { target: expect.stringMatching(/^evaluacion-/), pop: false, whileEntering: false },
      ]);
  });

  // Squash and stretch: decenas de toques por inspección; el botón se aplasta
  // y rebota para sentir que quedó marcado.
  test("Cumple / No cumple se aplastan al oprimirlos y rebotan al soltar", async ({ page }) => {
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    await scan(page);
    const noCumple = concept(page, "Manómetro").getByRole("button", { name: "No cumple" });
    await expect(noCumple).toBeVisible();

    const { pressed, stretchPeak, released } = await pressAndRelease(page, noCumple);
    expect(pressed).toEqual({ x: 1.06, y: 0.92 });
    expect(stretchPeak).toBeGreaterThan(1.005);
    expect(released).toEqual({ x: 1, y: 1 });
    await expect(noCumple).toHaveAttribute("aria-pressed", "true");
    // Aplastado queda por encima de sus vecinos (botones unidos).
    const cumple = concept(page, "Manómetro").getByRole("button", { name: "Cumple", exact: true });
    expect((await pressAndRelease(page, cumple)).pressed).toEqual({ x: 1.06, y: 0.92 });
    await expect(cumple).toHaveAttribute("aria-pressed", "true");
  });

  test("con 'reducir movimiento' Cumple / No cumple no se deforman", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    // El desplazamiento hasta la tarjeta escaneada tampoco es suave: si lo
    // fuera, el toque podía caer a media marcha en otro botón.
    await page.evaluate(() => {
      const main = document.querySelector("main#contenido")!;
      (window as unknown as { __scrolls: number }).__scrolls = 0;
      main.addEventListener(
        "scroll",
        () => (window as unknown as { __scrolls: number }).__scrolls++,
      );
    });
    await scan(page);
    const noCumple = concept(page, "Manómetro").getByRole("button", { name: "No cumple" });
    await expect(noCumple).toBeInViewport();
    await page.waitForTimeout(400);
    expect(
      await page.evaluate(() => (window as unknown as { __scrolls: number }).__scrolls),
    ).toBeLessThanOrEqual(1);
    const { pressed, stretchPeak } = await pressAndRelease(page, noCumple);
    expect(pressed).toEqual({ x: 1, y: 1 });
    expect(stretchPeak).toBe(1);
    await expect(noCumple).toHaveAttribute("aria-pressed", "true");
  });

  // Anticipation: si aún no hay permiso de cámara, mientras el navegador lo
  // pide se avisa para qué es (antes, la pregunta llegaba sin contexto).
  const CAMERA_HINT =
    "El navegador te pedirá permiso para usar la cámara: elige «Permitir» para leer el QR.";

  test("sin permiso todavía, mientras se pide avisa para qué es la cámara", async ({ page }) => {
    // La cámara tarda en responder: como si el navegador esperara la respuesta.
    await fakeCamera(page, { qr: String(TEAM_ID), delayMs: 1_500 });
    await page.goto("/extinguisher-inspection/form");
    await expect(page.getByRole("combobox", { name: "Planta" })).toBeVisible();
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);

    await scan(page);
    const dialog = page.getByRole("dialog", { name: "Escanear QR de Equipo de Emergencia" });
    const hint = dialog.getByRole("alert").filter({ hasText: CAMERA_HINT });
    await expect(hint).toBeVisible();
    // Sobre el visor: no lo mueve.
    await waitForDialogGrow(page);
    const video = dialog.locator("video");
    const before = await video.boundingBox();
    await waitForCameraImage(page);
    await expect(hint).toHaveCount(0);
    expect(await video.boundingBox()).toEqual(before);
  });

  test("con el permiso ya dado no se avisa nada", async ({ page, context }) => {
    await context.grantPermissions(["camera"]);
    await page.addInitScript((text) => {
      const w = window as unknown as { hintSeen: boolean };
      w.hintSeen = false;
      new MutationObserver(() => {
        if (document.body?.textContent?.includes(text)) w.hintSeen = true;
      }).observe(document, { childList: true, subtree: true });
    }, CAMERA_HINT);
    await fakeCamera(page, { qr: String(TEAM_ID), delayMs: 800 });
    await page.goto("/extinguisher-inspection/form");
    await expect(page.getByRole("combobox", { name: "Planta" })).toBeVisible();
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await scan(page);
    await waitForCameraImage(page);
    expect(await page.evaluate(() => (window as unknown as { hintSeen: boolean }).hintSeen)).toBe(
      false,
    );
  });

  test("un equipo de otra planta no se agrega", async ({ page }) => {
    await fakeCamera(page, { qr: String(TEAM_ID) });
    await page.goto("/extinguisher-inspection/form");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id + 1000));

    await scan(page);
    await expect(toast(page, "El equipo escaneado pertenece a una planta diferente")).toBeVisible();
  });

  // RUM: CLS 0.37 en tablets. El video tomaba el tamaño del stream y el
  // diálogo brincaba (973 → 446 px de alto) al llegar la imagen de la cámara
  // o al cambiar ésta de orientación. El visor tiene tamaño fijo.
  test("el visor del escáner no cambia de tamaño al llegar la imagen", async ({ page }) => {
    await fakeCamera(page, { qr: "sin-numero", delayMs: 1500 });
    await page.goto("/extinguisher-inspection/form");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await scan(page);
    const dialog = page.getByRole("dialog");
    const video = dialog.locator("video");
    await expect(video).toBeVisible();
    // Crece desde el botón: se mide ya completo.
    await waitForDialogGrow(page);
    const before = (await dialog.boundingBox())!;
    expect(await video.evaluate((node: HTMLVideoElement) => node.videoWidth)).toBe(0);

    await waitForCameraImage(page);
    expect(await dialog.boundingBox()).toEqual(before);
  });

  test("un QR sin número avisa", async ({ page }) => {
    await fakeCamera(page, { qr: "sin-numero" });
    await page.goto("/extinguisher-inspection/form");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await scan(page);
    await expect(toast(page, "El QR no contiene un ID válido")).toBeVisible();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  });

  // El aviso lo da axiosWrapper con el mensaje de la API, una sola vez.
  test("avisa si el equipo del QR no existe", async ({ page }) => {
    await fakeCamera(page, { qr: String(TEAM_ID) });
    await mockGet(
      page,
      `/emergency-teams/${TEAM_ID}`,
      { message: "No se encontró el equipo de emergencia" },
      { status: 404 },
    );
    await page.goto("/extinguisher-inspection/form");
    const [plant] = await sessionPlants(page);
    await pickOption(page, "Planta", plant.name);
    await scan(page);
    await expect(toast(page, "No se encontró el equipo de emergencia")).toHaveCount(1);
    await expect(toast(page, "No se pudo obtener el equipo de emergencia desde el QR")).toHaveCount(
      0,
    );
  });

  test("sin planta no abre el escáner", async ({ page }) => {
    await page.goto("/extinguisher-inspection/form");
    await expect(page.getByRole("combobox", { name: "Planta" })).toBeVisible();
    // Con una sola planta se elige sola; entonces no aplica.
    test.skip((await sessionPlants(page)).length === 1);
    await scan(page);
    await expect(toast(page, "Seleccione una planta antes de crear evaluación")).toBeVisible();
  });

  for (const [error, message] of [
    ["NotAllowedError", "Permiso de cámara denegado"],
    ["NotFoundError", "No se encontró ninguna cámara conectada."],
    ["OverconstrainedError", "No se encontró ninguna cámara conectada."],
    ["NotReadableError", "La cámara está en uso por otra aplicación"],
    ["AbortError", "No se pudo acceder a la cámara"],
    ["unsupported", "El navegador no permite usar la cámara"],
  ]) {
    test(`explica el error de cámara ${error}`, async ({ page }) => {
      await fakeCamera(page, { error });
      await page.goto("/extinguisher-inspection/form");
      const [plant] = await sessionPlants(page);
      await pickOption(page, "Planta", plant.name);
      await scan(page);
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(message);
    });
  }

  test("agrega evaluaciones a una inspección existente (sin guardar)", async ({ page }) => {
    const errors = trackPageErrors(page);
    const writes = await captureWrites(page);
    await page.goto("/extinguisher-inspection");
    const [plant] = await sessionPlants(page);
    const evaluation = {
      id: 9601,
      location: "E2E Bodega",
      extinguisherNumber: 77,
      typeOfExtinguisher: "CO2",
      capacity: 9,
      pressureManometer: "C",
      valve: "NC",
      hose: "NA",
      cylinder: "C",
      barrette: "C",
      seal: "C",
      cornet: "C",
      access: "C",
      support: "C",
      signaling: "C",
      nextRechargeDate: "2099-05-10",
      maintenanceDate: "2099-06-15",
      observations: null,
    };
    await mockGet(page, "/extinguisher-inspections/9600", {
      id: 9600,
      manufacturingPlant: plant,
      evaluations: [
        evaluation,
        {
          ...evaluation,
          id: 9603,
          extinguisherNumber: 78,
          location: "E2E Recepción",
          valve: "C",
          hose: "C",
          nextRechargeDate: "2099-08-20",
          maintenanceDate: "2099-09-25",
        },
      ],
    });

    await page.goto("/extinguisher-inspection/form?id=9600");
    await expect(
      page.getByRole("heading", {
        name: "Agregar evaluaciones a la inspección",
      }),
    ).toBeVisible();
    // Lo ya registrado llega plegado: invita a escanear el siguiente.
    await expect(page.getByText("Escanea el QR del siguiente extintor")).toBeVisible();
    await expect(page.getByText("2 extintores · 1 no cumple")).toBeVisible();
    await expect(page.getByText("0 nuevos")).toBeVisible();
    await expect(page.getByText("E2E Bodega")).toHaveCount(0);
    const showSaved = page.getByRole("button", { name: "Ver (2)" });
    await expect(showSaved).toHaveAttribute("aria-expanded", "false");
    await showSaved.click();
    await expect(page.getByRole("button", { name: "Ocultar" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const firstCard = page.getByRole("region", { name: "Evaluación del extintor 77", exact: true });
    const secondCard = page.getByRole("region", {
      name: "Evaluación del extintor 78",
      exact: true,
    });
    // En resumen (sin calendarios): resultado y fechas en una línea.
    await expect(firstCard).toContainText("E2E Bodega");
    await expect(firstCard).toContainText("1 no cumple");
    await expect(firstCard).toContainText("1 no aplica");
    await expect(firstCard).toContainText("Recarga 10/05/2099 · Mantenimiento 15/06/2099");
    await expect(secondCard).toContainText("Sin novedades");
    await expect(page.getByRole("group", { name: "Próxima recarga", exact: true })).toHaveCount(0);

    await firstCard.getByRole("button", { name: "Editar evaluación del extintor 77" }).click();
    // Solo se abre la que se tocó.
    await expect(firstCard.getByRole("group", { name: "Válvula", exact: true })).toBeVisible();
    await expect(secondCard.getByRole("button", { name: /^Editar/ })).toBeVisible();
    // Cambiar una fecha del primero conserva su mantenimiento y ambas fechas del segundo.
    await firstCard
      .getByRole("group", { name: "Próxima recarga", exact: true })
      .getByRole("spinbutton")
      .first()
      .click();
    await page.keyboard.type("11072099");
    // Las novedades guardadas aparecen marcadas en su concepto.
    await expect(
      firstCard
        .getByRole("group", { name: "Válvula", exact: true })
        .getByRole("button", { name: "No cumple" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      firstCard
        .getByRole("group", { name: "Manguera", exact: true })
        .getByRole("button", { name: "No aplica" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Contraer la deja en resumen con el cambio.
    await firstCard.getByRole("button", { name: "Contraer evaluación del extintor 77" }).click();
    await expect(firstCard).toContainText("Recarga 11/07/2099");

    await saveButton(page).click();
    await expect(toast(page, /^Inspección #\d+ actualizada$/)).toBeVisible();
    expect(writes).toEqual([
      {
        method: "PATCH",
        path: "/extinguisher-inspections/9600",
        body: {
          manufacturingPlantId: plant.id,
          evaluations: [
            expect.objectContaining({
              extinguisherNumber: "77",
              valve: "NC",
              hose: "NA",
              pressureManometer: "C",
              nextRechargeDate: "2099-07-11",
              maintenanceDate: "2099-06-15",
            }),
            expect.objectContaining({
              extinguisherNumber: "78",
              nextRechargeDate: "2099-08-20",
              maintenanceDate: "2099-09-25",
            }),
          ],
        },
      },
    ]);
    expect(errors).toEqual([]);
  });

  test("no guarda evaluaciones con número de extintor repetido", async ({ page }) => {
    const writes = await captureWrites(page);
    await page.goto("/extinguisher-inspection");
    const [plant] = await sessionPlants(page);
    const base = {
      location: "E2E",
      extinguisherNumber: 88,
      typeOfExtinguisher: "PQS",
      capacity: 6,
      pressureManometer: "C",
      valve: "C",
      hose: "C",
      cylinder: "C",
      barrette: "C",
      seal: "C",
      cornet: "C",
      access: "C",
      support: "C",
      signaling: "C",
      nextRechargeDate: null,
      observations: "",
    };
    await mockGet(page, "/extinguisher-inspections/9602", {
      id: 9602,
      manufacturingPlant: plant,
      evaluations: [
        { ...base, id: 1 },
        { ...base, id: 1 },
      ],
    });

    await page.goto("/extinguisher-inspection/form?id=9602");
    await page.getByRole("button", { name: "Ver (2)" }).click();
    await expect(page.getByRole("region", { name: "Evaluación del extintor 88" })).toHaveCount(2);
    await saveButton(page).click();
    await expect(toast(page, "No se pueden guardar evaluaciones con IDs o números")).toBeVisible();
    expect(writes).toEqual([]);
  });

  // Una inspección llega a 30–40 extintores: pintar todas las tarjetas
  // (calendarios y conceptos) bloqueaba segundos la pantalla en tablets.
  // Solo queda abierta la que se está llenando.
  test("al escanear otro extintor, el anterior queda en resumen y se puede reabrir", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    const writes = await captureWrites(page);
    const plant = await openWithCamera(page, [String(TEAM_ID), String(TEAM_ID + 1)]);
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    await mockGet(
      page,
      `/emergency-teams/${TEAM_ID + 1}`,
      emergencyTeam(plant.id, {
        id: TEAM_ID + 1,
        extinguisherNumber: "E2E-502",
        location: "E2E Pasillo sur",
      }),
    );
    const first = page.getByRole("region", { name: "Evaluación del extintor E2E-501" });
    const second = page.getByRole("region", { name: "Evaluación del extintor E2E-502" });
    const datePickers = page.getByRole("group", { name: "Próxima recarga", exact: true });

    await scan(page);
    await expect(first.getByRole("group", { name: "Manómetro", exact: true })).toBeVisible();
    await concept(page, "Sello").getByRole("button", { name: "No cumple" }).click();

    await showQr(page, 1);
    await scan(page);
    await expect(toast(page, `Equipo #${TEAM_ID + 1} agregado a la inspección`)).toBeVisible();
    // La nueva, abierta y arriba; la anterior, en una línea con lo que le falta.
    await expect(second.getByRole("group", { name: "Manómetro", exact: true })).toBeVisible();
    await expect(datePickers).toHaveCount(1);
    await expect(first).toContainText("1 no cumple");
    await expect(first.getByText("Faltan fechas")).toBeVisible();
    expect((await second.boundingBox())!.y).toBeLessThan((await first.boundingBox())!.y);
    await fillDate(page, "Próxima recarga", "10/05/2099");
    await fillDate(page, "Mantenimiento", "15/06/2099");

    // Reabrir la anterior no cierra la que se está llenando.
    await first.getByRole("button", { name: "Editar evaluación del extintor E2E-501" }).click();
    await expect(datePickers).toHaveCount(2);
    await second.getByRole("button", { name: "Contraer evaluación del extintor E2E-502" }).click();
    await expect(second).toContainText("Recarga 10/05/2099 · Mantenimiento 15/06/2099");
    await fillDate(page, "Próxima recarga", "11/05/2099");
    await fillDate(page, "Mantenimiento", "16/06/2099");

    await saveButton(page).click();
    await expect(toast(page, /^Inspección #\d+ registrada$/)).toBeVisible();
    expect(writes).toEqual([
      expect.objectContaining({
        method: "POST",
        body: {
          manufacturingPlantId: plant.id,
          evaluations: [
            expect.objectContaining({
              extinguisherNumber: "E2E-502",
              seal: "C",
              nextRechargeDate: "2099-05-10",
              maintenanceDate: "2099-06-15",
            }),
            expect.objectContaining({
              extinguisherNumber: "E2E-501",
              seal: "NC",
              nextRechargeDate: "2099-05-11",
              maintenanceDate: "2099-06-16",
            }),
          ],
        },
      }),
    ]);
    expect(errors).toEqual([]);
  });

  const savedInspection = async (page: Page, id: number, evaluationOverrides = {}) => {
    await page.goto("/extinguisher-inspection");
    const [plant] = await sessionPlants(page);
    await mockGet(page, `/extinguisher-inspections/${id}`, {
      id,
      manufacturingPlant: plant,
      evaluations: [
        {
          id: 9610,
          location: "E2E Bodega",
          extinguisherNumber: 77,
          typeOfExtinguisher: "CO2",
          capacity: 9,
          pressureManometer: "C",
          valve: "C",
          hose: "C",
          cylinder: "C",
          barrette: "C",
          seal: "C",
          cornet: "C",
          access: "C",
          support: "C",
          signaling: "C",
          nextRechargeDate: "2099-05-10",
          maintenanceDate: "2099-06-15",
          observations: null,
          ...evaluationOverrides,
        },
      ],
    });
    return plant;
  };

  test("escanear un extintor ya registrado lo abre para editarlo", async ({ page }) => {
    const writes = await captureWrites(page);
    await fakeCamera(page, { qr: String(TEAM_ID) });
    const plant = await savedInspection(page, 9606);
    await mockGet(
      page,
      `/emergency-teams/${TEAM_ID}`,
      emergencyTeam(plant.id, { extinguisherNumber: 77 }),
    );
    await page.goto("/extinguisher-inspection/form?id=9606");
    await expect(page.getByRole("button", { name: "Ver (1)" })).toBeVisible();

    await scan(page);
    await expect(
      toast(page, "El extintor 77 ya está en esta inspección: se abrió para editarlo"),
    ).toBeVisible();
    const card = page.getByRole("region", { name: "Evaluación del extintor 77" });
    await expect(page.getByRole("button", { name: "Ocultar" })).toBeVisible();
    await concept(page, "Válvula").getByRole("button", { name: "No cumple" }).click();
    await expect(card.getByText("1 no cumple")).toBeVisible();
    // No se agregó otra evaluación.
    await expect(page.getByText("0 nuevos")).toBeVisible();

    await saveButton(page).click();
    await expect(toast(page, /^Inspección #\d+ actualizada$/)).toBeVisible();
    expect(writes).toEqual([
      expect.objectContaining({
        method: "PATCH",
        body: {
          manufacturingPlantId: plant.id,
          evaluations: [expect.objectContaining({ extinguisherNumber: "77", valve: "NC" })],
        },
      }),
    ]);
  });

  test("un error en una evaluación registrada abre su grupo y su tarjeta", async ({ page }) => {
    const writes = await captureWrites(page);
    await savedInspection(page, 9607, { nextRechargeDate: "2020-01-01" });
    await page.goto("/extinguisher-inspection/form?id=9607");
    await expect(page.getByRole("button", { name: "Ver (1)" })).toBeVisible();

    await saveButton(page).click();
    const card = page.getByRole("region", { name: "Evaluación del extintor 77" });
    await expect(card.getByRole("alert")).toHaveText(
      "Próxima recarga: la fecha no puede ser anterior a hoy.",
    );
    // Con errores no se puede contraer ni ocultar.
    await expect(card.getByRole("button", { name: /^Contraer/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Ocultar" }).click();
    await expect(card.getByRole("alert")).toBeVisible();
    expect(writes).toEqual([]);
  });

  // El lector del navegador (Android, ChromeOS) lee el QR sin jsQR; y se lee
  // unas 5 veces por segundo, no en cada cuadro del video (tareas largas).
  test("usa el lector de QR del navegador cuando existe, sin leer cada cuadro", async ({
    page,
  }) => {
    await page.addInitScript((teamId) => {
      const state = window as unknown as { __detectAt: number[]; BarcodeDetector: unknown };
      state.__detectAt = [];
      state.BarcodeDetector = class {
        static async getSupportedFormats() {
          return ["qr_code"];
        }
        async detect() {
          state.__detectAt.push(performance.now());
          const call = state.__detectAt.length;
          if (call === 1) throw new Error("Cuadro sin imagen");
          return call < 5 ? [] : [{ rawValue: String(teamId) }];
        }
      };
    }, TEAM_ID);
    // La cámara simulada ve otro QR: si lo leyera jsQR, el equipo sería otro.
    const plant = await openWithCamera(page, "sin-numero");
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));

    await scan(page);
    await expect(toast(page, `Equipo #${TEAM_ID} agregado a la inspección`)).toBeVisible();
    const detectAt = await page.evaluate(
      () => (window as unknown as { __detectAt: number[] }).__detectAt,
    );
    expect(detectAt).toHaveLength(5);
    const gaps = detectAt.slice(1).map((at, index) => at - detectAt[index]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(150);
  });

  for (const [variant, detector] of [
    ["no lee QR", "formats"],
    ["falla al consultar formatos", "throws"],
  ]) {
    test(`si el lector del navegador ${variant}, lee con jsQR`, async ({ page }) => {
      await page.addInitScript((mode) => {
        (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class {
          static async getSupportedFormats() {
            if (mode === "throws") throw new Error("Sin soporte");
            return ["ean_13"];
          }
        };
      }, detector);
      const plant = await openWithCamera(page, String(TEAM_ID));
      await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
      await scan(page);
      await expect(toast(page, `Equipo #${TEAM_ID} agregado a la inspección`)).toBeVisible();
    });
  }

  test("al editar, muestra el esqueleto mientras llega la inspección, no el formulario vacío", async ({
    page,
  }) => {
    await page.goto("/extinguisher-inspection");
    const [plant] = await sessionPlants(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith("/api/v1/extinguisher-inspections/9604"),
      async (route) => {
        await held;
        await route.fulfill({ json: { id: 9604, manufacturingPlant: plant, evaluations: [] } });
      },
    );

    await page.goto("/extinguisher-inspection/form?id=9604");
    await expect(page.getByRole("status", { name: "Cargando…" })).toBeVisible();
    await expect(page.getByText("Aún no hay evaluaciones")).toHaveCount(0);

    release();
    await expect(
      page.getByRole("heading", { name: "Agregar evaluaciones a la inspección" }),
    ).toBeVisible();
    await expect(page.getByText("Aún no hay evaluaciones")).toBeVisible();
    await expect(page.getByRole("status", { name: "Cargando…" })).toHaveCount(0);
  });

  test("una inspección inexistente lo dice y deja volver a la lista", async ({ page }) => {
    await mockGet(page, "/extinguisher-inspections/9605", { message: "x" }, { status: 404 });
    await page.goto("/extinguisher-inspection/form?id=9605");
    await expect(page.getByText("Inspección no encontrada")).toBeVisible();
    await page.getByRole("button", { name: "Volver a la lista" }).click();
    await expect(page).toHaveURL(/\/extinguisher-inspection$/);
  });

  test("los errores del API de cada evaluación se muestran en su tarjeta y la fecha en su campo", async ({
    page,
  }) => {
    await page.route("**/api/v1/extinguisher-inspections", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 400,
            json: {
              statusCode: 400,
              code: "VALIDATION_FAILED",
              message: "Revisa 2 campos: Capacidad (renglón 1) y Próxima recarga (renglón 1).",
              error: "Bad Request",
              errors: {
                "evaluations.0.capacity": "Debe ser 1 o mayor.",
                "evaluations.0.nextRechargeDate": "Fecha no válida.",
              },
            },
          })
        : route.fallback(),
    );
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    await scan(page);
    await expect(page.getByText("E2E Pasillo norte")).toBeVisible();

    await fillDate(page, "Próxima recarga", "10/05/2099");
    await fillDate(page, "Mantenimiento", "15/06/2099");
    await saveButton(page).click();

    const card = page.getByRole("region", {
      name: "Evaluación del extintor E2E-501",
    });
    await expect(card.getByRole("alert")).toContainText("Capacidad: debe ser 1 o mayor.");
    await expect(card.getByRole("alert")).toContainText("Próxima recarga: fecha no válida.");
    await expect(toast(page, "Revisa los datos")).toBeVisible();
  });

  test("M1: agregar va arriba de las evaluaciones; Guardar y Cancelar al pie, con Guardar como principal", async ({
    page,
  }) => {
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    await scan(page);
    const card = page.getByRole("region", {
      name: "Evaluación del extintor E2E-501",
    });
    await expect(card).toBeVisible();

    const cancelButton = page.getByRole("button", {
      name: "Cancelar",
      exact: true,
    });
    const add = (await page.getByRole("button", { name: "Agregar evaluación" }).boundingBox())!;
    const cardBox = (await card.boundingBox())!;
    const cancel = (await cancelButton.boundingBox())!;
    const save = (await saveButton(page).boundingBox())!;

    expect(add.y).toBeLessThan(cardBox.y);
    // La barra de acciones queda fija al pie de la pantalla...
    const viewport = page.viewportSize()!;
    expect(cancel.y + cancel.height).toBeGreaterThan(viewport.height - 100);
    // ...y, al final de la página, después de las evaluaciones.
    await card.hover();
    await page.mouse.wheel(0, 5000);
    await expect
      .poll(async () => {
        const cardEnd = (await card.boundingBox())!;
        const bar = (await cancelButton.boundingBox())!;
        return bar.y - (cardEnd.y + cardEnd.height);
      })
      .toBeGreaterThan(0);
    // En escritorio, Guardar a la derecha de Cancelar.
    expect(save.x).toBeGreaterThan(cancel.x);
    await expect(saveButton(page)).toHaveClass(/MuiButton-contained/);
    await expect(page.getByRole("button", { name: "Cancelar", exact: true })).toHaveClass(
      /MuiButton-outlined/,
    );

    // Observaciones con su límite a la vista.
    const observations = card.getByLabel("Observaciones generales");
    await observations.fill("x".repeat(520));
    await expect(observations).toHaveValue("x".repeat(500));
    await expect(card.getByText("500 / 500")).toBeVisible();
  });

  test.describe("en celular", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("la lista se ve en tarjetas con sus acciones", async ({ page }) => {
      await mockGet(
        page,
        "/extinguisher-inspections",
        {
          data: [
            {
              id: 9600,
              inspectionDate: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              manufacturingPlant: { id: 1, name: "E2E Planta" },
              responsible: { id: 1, name: "E2E Responsable" },
              createdBy: { id: 1, name: "E2E Autor" },
              // La lista trae el conteo, no las evaluaciones.
              evaluationsCount: 2,
            },
          ],
          count: 1,
        },
        { when: (url) => url.searchParams.has("page") },
      );
      await page.goto("/extinguisher-inspection");

      await expect(page.getByRole("table")).toHaveCount(0);
      const card = page
        .getByRole("list", { name: "Inspecciones de extintores" })
        .getByRole("listitem");
      await expect(card).toContainText("Inspección #9600");
      await expect(card).toContainText("E2E Planta");
      await expect(card).toContainText("E2E Responsable");
      await expect(card).toContainText(/Evaluaciones\s*2/);
      await expect(
        card.getByRole("button", {
          name: "Descargar Excel de la inspección 9600",
        }),
      ).toBeVisible();
      // Inspección de hoy: se le pueden agregar evaluaciones.
      await expect(
        card.getByRole("button", {
          name: "Agregar evaluaciones a la inspección 9600",
        }),
      ).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("sin inspecciones muestra el vacío compartido", async ({ page }) => {
      await mockGet(
        page,
        "/extinguisher-inspections",
        { data: [], count: 0 },
        { when: (url) => url.searchParams.has("page") },
      );
      await page.goto("/extinguisher-inspection");
      await expect(page.getByText("Sin registros")).toBeVisible();
      await expect(page.getByText("No hay inspecciones con los filtros actuales.")).toBeVisible();
    });
  });
});

// En celular el calendario es un diálogo táctil. RUM registraba ~35 rage
// clicks por sesión en "Mes anterior": tras elegir el año volvía al mes actual
// y había que retroceder mes por mes. Ahora: año → mes → día, sin "OK".
test.describe("Inspección de extintores en celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("la fecha se elige con año, mes y día, sin flechas ni OK", async ({ page }) => {
    const errors = trackPageErrors(page);
    const plant = await openWithCamera(page, String(TEAM_ID));
    await mockGet(page, `/emergency-teams/${TEAM_ID}`, emergencyTeam(plant.id));
    await scan(page);

    const field = page.getByRole("group", { name: "Próxima recarga", exact: true });
    await page
      .getByRole("button", { name: /^Elige fecha/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");

    // Abre directo en los años.
    await dialog.getByRole("radio", { name: "2028" }).click();
    await dialog.getByRole("radio", { name: /^sept?/i }).click();
    await dialog.getByRole("gridcell", { name: "30" }).click();

    // Se cierra al elegir el día y el campo queda con la fecha.
    await expect(dialog).toHaveCount(0);
    await expect(field).toContainText(/30.*09.*2028/);
    expect(errors).toEqual([]);
  });
});

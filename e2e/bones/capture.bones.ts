import { writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from "../../app/_shared/utils/cookieNotice";
import {
  BONE_BREAKPOINTS,
  BONE_FIELDS,
  BONE_TARGETS,
  BONE_TOUCH_BELOW,
  boneViewport,
  routeBoneTarget,
} from "../support/bones";

// `pnpm bones`: mide cada pantalla de BONE_TARGETS en cada ancho y escribe
// su `<name>.bones.json` (esqueleto de BoneSkeleton). Corre contra la API
// local, como las e2e, con la respuesta del registro fija (support/bones).
// No es parte de `pnpm test:e2e`.

type Bone = [number, number, number, number, number | string];

interface Snapshot {
  width: number;
  height: number;
  bones: { x: number; y: number; w: number; h: number; r: number | string; c?: boolean }[];
}

declare global {
  interface Window {
    __BONEYARD_BUILD?: boolean;
    __BONEYARD_SNAPSHOT?: (el: Element, name: string) => Snapshot;
  }
}

// Corre en la página. boneyard pone un hueso en cada elemento sin hijos
// visibles (texto, ícono, campo, botón); antes de medir se ajusta la
// pantalla para que cada pieza sea un solo hueso del tamaño de lo que se ve.
// Solo afecta la captura.
const prepareAndSnapshot = async (
  el: Element,
  { name, fields }: { name: string; fields: string },
) => {
  const content = el.firstElementChild;
  if (!content || !window.__BONEYARD_SNAPSHOT) throw new Error("boneyard sin modo captura");
  // Sin transición: con la del tema (0.01 ms, aun con movimiento reducido)
  // `visibility` sigue "visible" mientras dura y se mediría igual.
  const hide = (node: Element) => {
    const { style } = node as HTMLElement;
    style.setProperty("transition", "none", "important");
    style.setProperty("visibility", "hidden", "important");
  };

  // La copia del título para lectores de pantalla (visuallyHidden, con
  // position: absolute) hace que se mida letra por letra el título animado
  // de PageHeader; sin ella, el título es un hueso.
  content
    .querySelectorAll("h1 > span:first-child:not([aria-hidden])")
    .forEach((span) => ((span as HTMLElement).style.display = "none"));
  // Campos de MUI: un bloque con su contorno, sin etiqueta, valor ni ícono.
  content.querySelectorAll(".MuiInputLabel-root").forEach(hide);
  content
    .querySelectorAll(
      fields
        .split(",")
        .map((field) => `${field.trim()} > *`)
        .join(", "),
    )
    .forEach(hide);
  // Barras de progreso: el riel completo, no la parte llena (que MUI recorre
  // con translateX).
  content.querySelectorAll('[role="progressbar"] > *').forEach(hide);
  // Gráficas de Highcharts: un bloque del tamaño de la gráfica.
  content.querySelectorAll(".highcharts-container > *").forEach(hide);
  // Lo que solo leen los lectores de pantalla (cajas de 1 px, como las
  // regiones de accesibilidad de Highcharts).
  content.querySelectorAll("*").forEach((node) => {
    const { width, height } = node.getBoundingClientRect();
    if (getComputedStyle(node).position === "absolute" && (width <= 1 || height <= 1)) hide(node);
  });
  // Lo fijo a la ventana (barras al pie) no tiene lugar en el contenido.
  content.querySelectorAll("*").forEach((node) => {
    if (getComputedStyle(node).position === "fixed") hide(node);
  });
  // Textos (y títulos o párrafos con spans adentro): del ancho de su texto,
  // no de la fila, si van alineados a la izquierda. No cambia renglones ni
  // altos.
  content.querySelectorAll<HTMLElement>("*").forEach((node) => {
    const isTextBlock = !node.children.length || /^(H[1-6]|P)$/.test(node.tagName);
    if (!isTextBlock || !node.textContent?.trim()) return;
    const style = getComputedStyle(node);
    if (style.display === "block" && ["start", "left"].includes(style.textAlign)) {
      node.style.width = "fit-content";
    }
  });

  // Que el navegador aplique los cambios antes de medir.
  for (let frame = 0; frame < 2; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const snapshot = window.__BONEYARD_SNAPSHOT(content, name);
  const width = snapshot.width;
  // En px, para comparar cajas.
  const box = ({ x, y, w, h }: Snapshot["bones"][number]) => ({
    left: (x / 100) * width,
    right: ((x + w) / 100) * width,
    top: y,
    bottom: y + h,
  });
  const visible = snapshot.bones.filter(({ c }) => !c);
  // Un hueso dentro de otro no se ve; con el color semitransparente solo
  // oscurece (p. ej. el ícono de un chip).
  const inside = (inner: ReturnType<typeof box>, outer: ReturnType<typeof box>) =>
    inner.left >= outer.left - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.bottom <= outer.bottom + 0.5;
  snapshot.bones = visible.filter(
    (bone, index) =>
      !visible.some(
        (other, otherIndex) =>
          otherIndex !== index &&
          inside(box(bone), box(other)) &&
          // Dos iguales: se queda el primero.
          (!inside(box(other), box(bone)) || otherIndex < index),
      ),
  );
  return snapshot;
};

// Un hueso por renglón: el archivo se puede revisar en un diff. Los fondos de
// tarjetas (`c`) no se dibujan en la app: no se guardan.
const serialize = (name: string, captures: Map<number, Snapshot>) => {
  const blocks = [...captures].map(([viewportWidth, { width, height, bones }]) => {
    const rows = bones
      .filter(({ c }) => !c)
      .map(({ x, y, w, h, r }): Bone => [x, y, w, h, r])
      .map((bone) => `          ${JSON.stringify(bone)}`);
    return [
      `    "${viewportWidth}": {`,
      `      "name": ${JSON.stringify(name)},`,
      `      "viewportWidth": ${viewportWidth},`,
      `      "width": ${width},`,
      `      "height": ${height},`,
      `      "bones": [`,
      rows.join(",\n"),
      `      ]`,
      `    }`,
    ].join("\n");
  });
  return `{\n  "breakpoints": {\n${blocks.join(",\n")}\n  }\n}\n`;
};

for (const target of BONE_TARGETS) {
  test(`esqueleto ${target.name}`, async ({ browser }, testInfo) => {
    const { baseURL, storageState, locale, timezoneId } = testInfo.project.use;
    const captures = new Map<number, Snapshot>();

    for (const width of BONE_BREAKPOINTS) {
      const context = await browser.newContext({
        baseURL,
        storageState,
        locale,
        timezoneId,
        // Sin animaciones de entrada: se mide la pantalla ya quieta.
        reducedMotion: "reduce",
        ...boneViewport(width),
      });
      await context.addInitScript(
        ([key, version]) => {
          // BoneSkeleton muestra la pantalla real y expone la medición.
          window.__BONEYARD_BUILD = true;
          // El aviso de cookies no es parte de la pantalla.
          localStorage.setItem(key, version);
        },
        [COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION] as const,
      );
      const page = await context.newPage();
      await routeBoneTarget(page, target);
      await page.goto(target.path);
      await target.prepare?.(page);
      await target.ready(page);
      // Catálogos de los selectores y fuentes: el alto de los textos depende de ellas.
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
        "táctil según el ancho",
      ).toBe(width < BONE_TOUCH_BELOW);

      const root = page.locator(`[data-boneyard="${target.name}"]`);
      await expect(root).toHaveCount(1);
      const snapshot = await root.evaluate(prepareAndSnapshot, {
        name: target.name,
        fields: BONE_FIELDS,
      });
      expect(snapshot.bones.length, `huesos en ${width}px`).toBeGreaterThan(0);
      captures.set(width, snapshot);
      await context.close();
    }

    writeFileSync(target.file, serialize(target.name, captures));
  });
}

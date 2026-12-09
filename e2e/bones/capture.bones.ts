import { writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION } from "../../app/_shared/utils/cookieNotice";
import {
  BONE_BREAKPOINTS,
  BONE_FIELDS,
  BONE_PIECES,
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
  { name, fields, pieces }: { name: string; fields: string; pieces: string },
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

  // Una tabla reparte el ancho de sus columnas según el contenido: lo que
  // cambia aquí (bloques de texto, renglones) no debe moverla. Se fijan los
  // anchos que tiene.
  content.querySelectorAll("table").forEach((table) => {
    const cells = [...(table.rows[0]?.cells ?? [])];
    const widths = cells.map((cell) => cell.getBoundingClientRect().width);
    table.style.width = `${table.getBoundingClientRect().width}px`;
    table.style.tableLayout = "fixed";
    cells.forEach((cell, index) => {
      cell.style.boxSizing = "border-box";
      cell.style.width = `${widths[index]}px`;
    });
  });

  // La copia del título para lectores de pantalla (visuallyHidden, con
  // position: absolute) hace que se mida letra por letra el título animado
  // de PageHeader; sin ella, el título es un hueso.
  content
    .querySelectorAll("h1 > span:first-child:not([aria-hidden])")
    .forEach((span) => ((span as HTMLElement).style.display = "none"));
  // boneyard toma una celda de tabla con solo texto como un hueso del
  // tamaño de la celda, e ignora el texto suelto junto a otros elementos
  // (p. ej. el título de una columna junto a su flecha de orden). Ese texto
  // va en un bloque en línea, que mide lo que el texto y parte los renglones
  // igual; en un contenedor flex o grid tampoco cambia el acomodo. Va antes
  // de ocultar nada: lo que se oculta por partes (p. ej. un chip) se lleva
  // también ese bloque.
  const wrapText = (nodes: ChildNode[]) => {
    const text = document.createElement("span");
    text.style.display = "inline-block";
    // Sin pasar de su caja: un texto cortado con "…" mide lo que se ve.
    text.style.maxWidth = "100%";
    text.style.overflow = "hidden";
    text.style.textOverflow = "inherit";
    text.style.verticalAlign = "top";
    nodes[0].before(text);
    text.append(...nodes);
  };
  const isText = (node: ChildNode) =>
    node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim();
  content.querySelectorAll("td, th").forEach((cell) => {
    const inline = [...cell.children].every((child) =>
      ["inline", "contents"].includes(getComputedStyle(child).display),
    );
    if (!inline) return;
    if (cell.textContent?.trim()) wrapText([...cell.childNodes]);
    // Sin texto (p. ej. una firma): cada imagen o ícono, su propio hueso.
    else
      for (const child of cell.children) {
        if (getComputedStyle(child).display === "inline") {
          (child as HTMLElement).style.display = "inline-block";
        }
      }
  });
  content.querySelectorAll("*").forEach((node) => {
    if (!node.children.length || !/flex|grid/.test(getComputedStyle(node).display)) return;
    [...node.childNodes].filter(isText).forEach((text) => wrapText([text]));
  });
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
  // Chips y lo que hace de botón sin serlo (acciones de fila, títulos de
  // columna que ordenan): un bloque, no ícono y texto por separado.
  content.querySelectorAll(`:is(${pieces}) > *`).forEach(hide);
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
  // Cajas vacías y sin fondo ni borde (espaciadores, el riel de
  // "Actualizando", celdas sin dato): no se ven, no son hueso.
  content.querySelectorAll("*").forEach((node) => {
    if (node.children.length || node.textContent?.trim()) return;
    if (/^(img|svg|video|canvas|input|button|textarea|select)$/i.test(node.tagName)) return;
    const style = getComputedStyle(node);
    const surface =
      !["rgba(0, 0, 0, 0)", "transparent"].includes(style.backgroundColor) ||
      style.backgroundImage !== "none" ||
      parseFloat(style.borderTopWidth) > 0 ||
      parseFloat(style.borderBottomWidth) > 0;
    // El borde de una celda es la línea de la fila, no un bloque.
    if (!surface || /^(td|th)$/i.test(node.tagName)) hide(node);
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
  // Un texto de varios renglones: un hueso por renglón, no un bloque. Se
  // agrupan las palabras por renglón y cada uno va en un bloque que no se
  // parte; caben igual que antes, así que no cambia el acomodo. Si una
  // palabra se partió (overflow-wrap: anywhere), se queda como estaba.
  const splitLines = (node: HTMLElement) => {
    const parts = (node.textContent ?? "").trim().split(/\s+/);
    const words = parts.map((part) => {
      const word = document.createElement("span");
      word.textContent = part;
      return word;
    });
    const original = node.textContent;
    node.replaceChildren(...words.flatMap((word, index) => (index ? [" ", word] : [word])));
    const lines: string[][] = [];
    let top = 0;
    for (const word of words) {
      const rects = word.getClientRects();
      if (rects.length !== 1) {
        node.textContent = original;
        return;
      }
      if (!lines.length || Math.abs(rects[0].top - top) > 2) lines.push([]);
      top = rects[0].top;
      lines.at(-1)!.push(word.textContent ?? "");
    }
    node.replaceChildren(
      ...lines.flatMap((line, index) => {
        const block = document.createElement("span");
        block.style.display = "inline-block";
        block.style.whiteSpace = "nowrap";
        block.dataset.boneLine = "";
        block.textContent = line.join(" ");
        return index ? [" ", block] : [block];
      }),
    );
  };
  content.querySelectorAll<HTMLElement>("*").forEach((node) => {
    if (node.children.length || !node.textContent?.trim()) return;
    if (/^(button|input|textarea|select|option)$/i.test(node.tagName)) return;
    const style = getComputedStyle(node);
    if (style.visibility !== "visible" || style.display === "none") return;
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    if (node.getBoundingClientRect().height > lineHeight * 1.5) splitLines(node);
  });

  // Que el navegador aplique los cambios antes de medir.
  for (let frame = 0; frame < 2; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const snapshot = window.__BONEYARD_SNAPSHOT(content, name);
  const LINE_GAP = 4;
  const width = snapshot.width;
  // En px, para comparar cajas.
  const box = ({ x, y, w, h }: Snapshot["bones"][number]) => ({
    left: (x / 100) * width,
    right: ((x + w) / 100) * width,
    top: y,
    bottom: y + h,
  });
  // Renglones de un texto partido: con aire entre uno y otro, como los
  // esqueletos de texto de MUI (si no, se ven como un bloque).
  const origin = content.getBoundingClientRect();
  content.querySelectorAll("[data-bone-line]").forEach((line) => {
    const rect = line.getBoundingClientRect();
    const bone = snapshot.bones.find(
      (candidate) =>
        Math.abs(candidate.y - Math.round(rect.top - origin.top)) <= 1 &&
        Math.abs(box(candidate).left - (rect.left - origin.left)) <= 1 &&
        Math.abs(candidate.h - Math.round(rect.height)) <= 1,
    );
    if (bone) {
      bone.y += LINE_GAP / 2;
      bone.h -= LINE_GAP;
    }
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
        pieces: BONE_PIECES,
      });
      expect(snapshot.bones.length, `huesos en ${width}px`).toBeGreaterThan(0);
      captures.set(width, snapshot);
      await context.close();
    }

    writeFileSync(target.file, serialize(target.name, captures));
  });
}

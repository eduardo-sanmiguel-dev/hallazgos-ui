import { expect, type Locator, type Page } from "@playwright/test";

import { PAGE_ENTER_ANIMATION_ID, TITLE_CHAR_ANIMATION } from "../../app/_shared/utils/pageEnter";

/**
 * Espera a que la pantalla termine de entrar (tarjetas escalonadas y letras
 * del título, ver pageEnter.ts): antes de medir posiciones o tamaños, que
 * cambian mientras las tarjetas suben y crecen.
 */
export const waitForPageEnter = async (page: Page) => {
  await page.waitForFunction(
    ({ id, name }) =>
      !document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === "running" &&
            (animation.id === id || (animation as CSSAnimation).animationName === name),
        ),
    { id: PAGE_ENTER_ANIMATION_ID, name: TITLE_CHAR_ANIMATION },
  );
};

/**
 * Despliega la barra "Filtros" (inicia cerrada). Sin barra visible (p. ej. en
 * un formulario o detrás de un diálogo) no hace nada.
 */
export const openFilters = async (page: Page) => {
  // La ruta SPA se monta después de restaurar la sesión y cargar su módulo.
  await expect(page.locator("main#contenido")).toBeVisible();
  // La página se pinta cuando ya se conoce la sesión (RouteAccessGuard).
  await expect(page.locator("[data-route-access=pending]")).toHaveCount(0);
  const toggle = page
    .getByRole("region", { name: "Filtros" })
    .getByRole("button", { name: /^Filtros/ });
  if (!(await toggle.count())) return;
  if ((await toggle.getAttribute("aria-expanded")) === "false") {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    // El panel se despliega con una transición (Collapse): un clic a media
    // transición podía caer en un botón que todavía se movía y no hacer nada
    // (p. ej. "Restablecer orden" en celular con la suite completa). Solo
    // transiciones: un spinner o un esqueleto animan sin fin.
    const panel = page.locator(`[id="${await toggle.getAttribute("aria-controls")}"]`);
    await panel.evaluate((element) =>
      Promise.all(
        element
          .getAnimations({ subtree: true })
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
  }
};

/** Elige una opción de un SelectDefault (Autocomplete de MUI) por su etiqueta. */
export const pickOption = async (page: Page, label: string, option?: string | RegExp) => {
  await openFilters(page);
  const input = page.getByRole("combobox", { name: label, exact: true });
  await expect(input).toBeEnabled();
  await input.click();

  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  const options = listbox.getByRole("option");
  await expect(options.first()).toBeVisible();

  const target = option ? options.filter({ hasText: option }).first() : options.first();
  const text = (await target.innerText()).trim();
  await target.click();
  return text;
};

/** Número del chip "N registros" de la barra de filtros. */
export const recordCount = async (page: Page) => {
  const chip = page.getByText(/^\d+ registros?$/).first();
  await expect(chip).toBeVisible();
  return Number((await chip.innerText()).split(" ")[0]);
};

/**
 * Aviso (toast) con el texto dado; no confunde textos de ayuda iguales. Se
 * busca por atributo y no por rol: con un diálogo abierto, MUI marca el resto
 * de la página con aria-hidden.
 */
export const toast = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]").getByText(text);

/** Falla la prueba si la página lanza un error de JavaScript. */
export const trackPageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
};

/**
 * Cuenta los crossfade (View Transitions) que inicia la página: pestañas con
 * `crossfade()` y navegaciones de React Router con `viewTransition`. Llamar
 * antes de `page.goto`; leer con `viewTransitions(page)`.
 */
export const countViewTransitions = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { viewTransitions: number };
    w.viewTransitions = 0;
    const original = document.startViewTransition?.bind(document);
    if (!original) return;
    document.startViewTransition = ((update: () => void) => {
      w.viewTransitions++;
      return original(update);
    }) as typeof document.startViewTransition;
  });

export const viewTransitions = (page: Page) =>
  page.evaluate(() => (window as unknown as { viewTransitions: number }).viewTransitions);

/** Elige las primeras `count` opciones de un multiselect de MUI y lo cierra. */
export const pickMany = async (page: Page, label: string, count = 1) => {
  await openFilters(page);
  await page.getByRole("combobox", { name: label, exact: true }).click();

  // "Todos" / "Ninguno" seleccionan o limpian todo: no cuentan.
  const options = page
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasNotText: /^(Todos|Ninguno)$/ });
  await expect(options.first()).toBeVisible();

  const picked: string[] = [];
  for (let i = 0; i < count; i++) {
    const option = options.nth(i);
    picked.push((await option.innerText()).trim());
    await option.click();
  }
  await page.keyboard.press("Escape");
  return picked;
};

/** Escribe una fecha DD/MM/AAAA en un DatePicker de MUI X. */
export const fillDate = async (page: Page, label: string, date: string) => {
  await openFilters(page);
  await page.getByRole("group", { name: label }).getByRole("spinbutton").first().click();
  await page.keyboard.type(date.replace(/\D/g, ""));
};

/** Elige planta en SelectManufacturingPlantsOwn (con una sola, se elige sola). */
export const choosePlant = async (page: Page) => {
  await openFilters(page);
  const input = page.getByRole("combobox", { name: "Planta", exact: true });
  // SelectDefault pinta la opción elegida junto al input (renderValue), no
  // dentro de él: se revisa el texto del Autocomplete.
  const selected = page
    .locator(".MuiAutocomplete-root", { has: input })
    .locator(".MuiAutocomplete-renderedValue, .MuiInputBase-root");
  await expect(input).toBeVisible();
  if (!(await selected.first().innerText()).replace(/Planta/g, "").trim()) {
    await pickOption(page, "Planta");
  }
};

/** Plantas del usuario según la sesión que el layout carga al entrar. */
export const sessionPlants = async (page: Page) => {
  // El loader restaura la sesión antes de montar la página cargada por ruta.
  await expect(page.locator("main#contenido")).toBeVisible();
  const handle = await page.waitForFunction(
    () =>
      JSON.parse(sessionStorage.getItem("user-session") || "{}").state?.manufacturingPlants
        ?.length && JSON.parse(sessionStorage.getItem("user-session")!).state.manufacturingPlants,
  );
  return (await handle.jsonValue()) as { id: number; name: string }[];
};

/**
 * Baja el contenido (`main#contenido`, el que hace scroll) hasta `top`. Si la
 * página es corta, antes le agrega alto para poder bajar.
 */
export const scrollContent = async (page: Page, top: number) => {
  // Con la página aún cargando, el contenido cambia de alto y el scroll se
  // recorta (o vuelve al inicio).
  await page.waitForLoadState("networkidle");
  const main = page.locator("main#contenido");
  await main.evaluate((el, top) => {
    if (el.scrollHeight - el.clientHeight < top) {
      const spacer = document.createElement("div");
      spacer.style.height = `${top + el.clientHeight}px`;
      el.append(spacer);
    }
    el.scrollTo({ top });
  }, top);
};

/** Un énfasis (emphasize.ts): a qué elemento y si traía el "pop". */
export interface EmphasisRecord {
  /** `data-evidence-id` o `id` del elemento enfatizado. */
  target: string;
  pop: boolean;
  /** Seguía corriendo la entrada de la pantalla al enfatizar. */
  whileEntering: boolean;
}

/**
 * Registra, desde la carga, los énfasis y las vibraciones del navegador
 * (navigator.vibrate se reemplaza por un espía).
 */
export const trackEmphasis = (page: Page) =>
  page.addInitScript(
    ({ emphasisId, enterId }) => {
      const w = window as unknown as { __emphases: unknown[]; __vibrations: unknown[] };
      w.__emphases = [];
      w.__vibrations = [];
      const { animate } = Element.prototype as { animate: Element["animate"] & ThisType<Element> };
      Element.prototype.animate = function (this: Element, keyframes, options) {
        if (typeof options === "object" && options.id === emphasisId) {
          w.__emphases.push({
            target:
              this.getAttribute("data-evidence-id") ?? this.getAttribute("data-row-key") ?? this.id,
            pop: Array.isArray(keyframes) && keyframes.some((frame) => "transform" in frame),
            whileEntering: document
              .getAnimations()
              .some((animation) => animation.id === enterId && animation.playState === "running"),
          });
        }
        return animate.call(this, keyframes, options);
      };
      Object.defineProperty(navigator, "vibrate", {
        configurable: true,
        value: (pattern: number | number[]) => {
          w.__vibrations.push(pattern);
          return true;
        },
      });
    },
    { emphasisId: "emphasis", enterId: PAGE_ENTER_ANIMATION_ID },
  );

export const emphases = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __emphases: EmphasisRecord[] }).__emphases,
  ) as Promise<EmphasisRecord[]>;

export const vibrations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vibrations: unknown[] }).__vibrations);

/** Nombres de transición (View Transitions) en la foto de antes y la de después. */
export interface SharedSnapshot {
  before: string[];
  after?: string[];
}

/**
 * Anota, desde la carga, los nombres de cada transición (antes y después).
 * Las fotos del hallazgo dicen además cuál: "#1" (miniatura) o "#visor".
 */
export const recordSharedNames = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { snapshots: SharedSnapshot[] };
    w.snapshots = [];
    const original = document.startViewTransition?.bind(document);
    if (!original) return;
    const which = (element: HTMLElement) =>
      element.dataset.photoIndex !== undefined
        ? `#${element.dataset.photoIndex}`
        : element.hasAttribute("data-photo-viewer")
          ? "#visor"
          : "";
    const names = () =>
      [...document.querySelectorAll<HTMLElement>("*")]
        .map((element) => {
          const name = getComputedStyle(element).viewTransitionName;
          return name && name !== "none" && name !== "root" ? name + which(element) : "";
        })
        .filter(Boolean)
        .sort();
    document.startViewTransition = ((update: () => void) => {
      const snapshot: SharedSnapshot = { before: names() };
      w.snapshots.push(snapshot);
      // El cambio puede ser asíncrono (React Router) o no (flushSync).
      return original(async () => {
        await Promise.resolve(update() as unknown);
        snapshot.after = names();
      });
    }) as typeof document.startViewTransition;
  });

export const sharedSnapshots = (page: Page) =>
  page.evaluate(() => (window as unknown as { snapshots: SharedSnapshot[] }).snapshots);

/** Elementos con nombre de transición (al terminar, ninguno). */
export const namesLeft = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>("*")].filter((element) => {
        const name = getComputedStyle(element).viewTransitionName;
        return name && name !== "none" && name !== "root";
      }).length,
  );

/**
 * Espera a que los diálogos terminen de crecer desde donde se tocaron
 * (OriginGrow): antes de medir su tamaño.
 */
export const waitForDialogGrow = (page: Page) =>
  page.waitForFunction(
    (id) =>
      !document
        .getAnimations()
        .some((animation) => animation.id === id && animation.playState === "running"),
    "dialog-origin",
  );

/** Escala de un elemento (x, y) según su `transform` calculado. */
const scaleOf = (locator: Locator, timeout?: number) =>
  locator.evaluate(
    (element) => {
      const { a, d } = new DOMMatrix(getComputedStyle(element).transform);
      return { x: Math.round(a * 1000) / 1000, y: Math.round(d * 1000) / 1000 };
    },
    undefined,
    { timeout },
  );

/**
 * Squash and stretch: oprime el control y devuelve su forma ya aplastada, luego
 * lo suelta y devuelve la escala vertical más alta del regreso y la forma final
 * (`null` si el control ya no se ve, p. ej. porque navegó).
 */
export const pressAndRelease = async (page: Page, control: Locator) => {
  // Quieto antes de oprimir: si algo aún entra o se enfatiza (p. ej. la tarjeta
  // recién escaneada crece y se desplaza), el dedo caería en otro lugar al
  // soltar y no sería un clic.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getComputedTiming().iterations === Infinity,
      ),
  );
  const box = (await control.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // La bajada dura 90 ms (la transición va por tiempo, no por cuadros).
  await page.waitForTimeout(200);
  const pressed = await scaleOf(control);
  // El regreso dura 320 ms: con la máquina cargada, la prueba llegaba a
  // mirarlo ya terminado. Mientras se mide, las animaciones van 10 veces más
  // lentas (solo en la prueba).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.1 });
  await page.mouse.up();
  // Al soltar, la transición de regreso se recorre paso a paso (pausada): con
  // la máquina cargada, muestrear por cuadros se saltaba el estiramiento, que
  // dura un instante. Sin transición (reducir movimiento), no hay estiramiento.
  const stretchPeak = (await control.isVisible())
    ? await control
        .evaluate(
          (element) => {
            const release = element
              .getAnimations()
              .find(
                (animation): animation is CSSTransition =>
                  animation instanceof CSSTransition &&
                  animation.transitionProperty === "transform",
              );
            if (!release) return new DOMMatrix(getComputedStyle(element).transform).d;
            release.pause();
            const duration = Number(release.effect?.getComputedTiming().duration ?? 0);
            let peak = 0;
            for (let time = 0; time <= duration; time += 5) {
              release.currentTime = time;
              peak = Math.max(peak, new DOMMatrix(getComputedStyle(element).transform).d);
            }
            release.finish();
            return peak;
          },
          undefined,
          { timeout: 1_000 },
        )
        .catch(() => 0)
    : 0;
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
  await cdp.detach();
  // Si al soltar navegó y el control ya no está (o se va mientras se mide),
  // no hay forma final.
  const released = (await control.isVisible())
    ? await scaleOf(control, 1_000).catch(() => null)
    : null;
  return { pressed, stretchPeak, released };
};

/**
 * Arrastre táctil real (CDP: genera toques y punteros, respeta
 * `touch-action`). `steps` movimientos cada `stepMs`: con 0 es un
 * lanzamiento rápido; `holdMs` lo detiene antes de soltar.
 */
export const touchDrag = async (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  { steps = 6, stepMs = 0, holdMs = 0, frameMs = 0 } = {},
) => {
  const cdp = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
  // Con frameMs, cada evento lleva su marca de tiempo (event.timeStamp) a
  // ritmo fijo: la velocidad del gesto no depende de lo que tarde la máquina
  // (con la suite completa, un "lanzar" salía lento y la foto no se cerraba).
  const start = Date.now() / 1000;
  const time = (index: number) => (frameMs ? { timestamp: start + (index * frameMs) / 1000 } : {});
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: at(from.x, from.y),
    ...time(0),
  });
  for (let step = 1; step <= steps; step++) {
    const x = from.x + ((to.x - from.x) * step) / steps;
    const y = from.y + ((to.y - from.y) * step) / steps;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(x, y),
      ...time(step),
    });
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
    ...time(steps + 1),
  });
  await cdp.detach();
};

/**
 * Durante un gesto táctil, `performance.now()` avanza `frameMs` por cada
 * movimiento (un dedo a ritmo fijo), sin importar lo que tarden las
 * esperas con la máquina cargada. Fuera del gesto es el reloj real (nunca
 * retrocede). Para lo que mide la velocidad así, como el menú de MUI.
 */
export const steadyTouchClock = (page: Page, frameMs: number) =>
  page.addInitScript((frame) => {
    const real = performance.now.bind(performance);
    let virtual: number | null = null;
    let floor = 0;
    performance.now = () => {
      if (virtual !== null) return virtual;
      floor = Math.max(floor, real());
      return floor;
    };
    const opts = { capture: true, passive: true };
    window.addEventListener("touchstart", () => (virtual = performance.now()), opts);
    window.addEventListener("touchmove", () => virtual !== null && (virtual += frame), opts);
    const end = () => {
      if (virtual !== null) floor = Math.max(floor, virtual);
      virtual = null;
    };
    window.addEventListener("touchend", end, opts);
    window.addEventListener("touchcancel", end, opts);
  }, frameMs);

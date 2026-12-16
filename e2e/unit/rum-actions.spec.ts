import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test, vi } from "vite-plus/test";
import {
  contextualActionName,
  mutationAction,
  rumModule,
} from "../../app/_shared/utils/rumActionNames";
import { shouldSendRumEvent, trackPressTargets } from "../../app/_shared/utils/rum";
import {
  registerRumInstance,
  trackRowsPerPageChange,
  trackSortChange,
  trackSystemResult,
} from "../../app/_shared/utils/rumActions";
import { TEXT_ENTRY_SELECTOR } from "../../app/_shared/utils/rumControls";

describe("Nombres de acciones de RUM", () => {
  test("distingue firma y entrega, conservando el módulo de origen", () => {
    for (const label of ["Guardar firma", "Guardar entrega de EPP"]) {
      const event = {
        type: "action",
        action: { type: "click", target: { name: label } },
        view: { url: "https://comportarte.com/epp?employee=123" },
        context: { existing: true },
      };
      expect(shouldSendRumEvent(event)).toBe(true);
      expect(event.action.target.name).toBe(`EPP · ${label}`);
      expect(event.context).toEqual({ existing: true, ui_module: "EPP" });
    }
  });
  test("usa la vista del clic, aunque después se navegue a otro módulo", () => {
    expect(contextualActionName("Editar", "https://comportarte.com/employees?search=Nombre")).toBe(
      "Colaboradores · Editar",
    );
    expect(rumModule("/gemba-walk/calendar/form?id=22")).toBe("Gemba Walk / Calendario");
    expect(rumModule("/business-intelligence/epp")).toBe("Inteligencia de negocio / EPP");
    expect(rumModule("/privacy")).toBe("Privacidad");
    expect(rumModule("/terms")).toBe("Términos");
    expect(rumModule("/unsubscribe?token=7.abc")).toBe("Baja de correos");
  });
  test("no renombra eventos del sistema ni altera otros eventos", () => {
    const event = {
      type: "action",
      action: {
        type: "custom",
        target: { name: "EPP · Guardar entrega · Confirmado por servidor" },
      },
      view: { url: "/epp" },
    };
    const original = structuredClone(event);
    expect(shouldSendRumEvent(event)).toBe(true);
    expect(event).toEqual(original);
    expect(shouldSendRumEvent({ type: "resource", action: { target: { name: "recurso" } } })).toBe(
      true,
    );
  });
  test("los trazos de firma siguen excluidos de frustración", () => {
    expect(
      shouldSendRumEvent({
        type: "action",
        action: { type: "click", target: { name: "firma-trazo" } },
        view: { url: "/epp" },
      }),
    ).toBe(false);
  });
});

// Sin DOM en las unitarias: un Element mínimo con lo que usa el filtro
// (`closest`, `matches`, `style`). El DOM real de Highcharts lo cubre
// dashboard.spec.ts.
class FakeElement {
  style = { cursor: "" };
  constructor(
    private readonly options: {
      control?: FakeElement | null;
      point?: boolean;
      textEntry?: boolean;
      cursorAncestor?: FakeElement | null;
      cursor?: string;
      name?: string;
    } = {},
  ) {
    this.style.cursor = options.cursor ?? "";
  }
  closest(selector: string) {
    if (selector === '[style*="cursor"]') return this.options.cursorAncestor ?? null;
    return this.options.control === undefined ? this : this.options.control;
  }
  matches(selector: string) {
    if (selector === TEXT_ENTRY_SELECTOR) return !!this.options.textEntry;
    return selector === ".highcharts-point" && !!this.options.point;
  }
  contains(other: unknown) {
    return other === this || (other instanceof FakeElement && other.options.control === this);
  }
  getAttribute() {
    return null;
  }
}

describe("Clics de frustración: solo en controles", () => {
  const click = (target: FakeElement) => ({
    event: {
      type: "action",
      action: { type: "click", target: { name: "Interactive chart" } },
      view: { url: "https://comportarte.com/dashboard" },
    },
    context: { events: [{ target }] },
  });

  test("descarta el fondo y los ejes de una gráfica", () => {
    vi.stubGlobal("Element", FakeElement);
    // `.highcharts-container` ya no es control: closest no encuentra ninguno.
    const background = new FakeElement({ control: null });
    const { event, context } = click(background);
    expect(shouldSendRumEvent(event, context)).toBe(false);
    vi.unstubAllGlobals();
  });

  test("descarta las barras de una gráfica sin clic y conserva las que sí tienen", () => {
    vi.stubGlobal("Element", FakeElement);
    const plain = new FakeElement({ point: true });
    expect(shouldSendRumEvent(click(plain).event, click(plain).context)).toBe(false);

    const otherCursor = new FakeElement({
      point: true,
      cursorAncestor: new FakeElement({ cursor: "default" }),
    });
    expect(shouldSendRumEvent(click(otherCursor).event, click(otherCursor).context)).toBe(false);

    const clickable = new FakeElement({
      point: true,
      cursorAncestor: new FakeElement({ cursor: "pointer" }),
    });
    const sent = click(clickable);
    expect(shouldSendRumEvent(sent.event, sent.context)).toBe(true);
    expect(sent.event.action.target.name).toBe("Dashboard · Interactive chart");
    vi.unstubAllGlobals();
  });

  test("usa el elemento donde empezó el clic, no donde se soltó", () => {
    vi.stubGlobal("Element", FakeElement);
    const listeners: Record<string, (event: Event) => void> = {};
    trackPressTargets({
      addEventListener: (type: string, listener: unknown) => {
        listeners[type] = listener as (event: Event) => void;
      },
    });
    // Presiona en el espacio bajo "Filtros" y suelta sobre el botón.
    const whitespace = new FakeElement({ control: null });
    const button = new FakeElement();
    const release = { target: button } as unknown as Event;
    listeners.pointerdown({ target: whitespace } as unknown as Event);
    listeners.pointerup(release);
    // Otro clic antes de que el SDK entregue la acción: no la cambia.
    listeners.pointerdown({ target: button } as unknown as Event);

    const event = {
      type: "action",
      action: { type: "click", target: { name: "Filtros" } },
      view: { url: "https://comportarte.com/hallazgos" },
    };
    expect(shouldSendRumEvent(event, { events: [release] })).toBe(false);

    // Presiona y suelta en el botón: se envía.
    const press = { target: button } as unknown as Event;
    listeners.pointerdown(press);
    const releaseOnButton = { target: button } as unknown as Event;
    listeners.pointerup(releaseOnButton);
    expect(
      shouldSendRumEvent(
        { ...event, action: { type: "click", target: { name: "Ocultar filtros" } } },
        { events: [releaseOnButton] },
      ),
    ).toBe(true);
    vi.unstubAllGlobals();
  });

  test("presionar un control y soltar en otro es arrastre, no clic", () => {
    vi.stubGlobal("Element", FakeElement);
    const listeners: Record<string, (event: Event) => void> = {};
    trackPressTargets({
      addEventListener: (type: string, listener: unknown) => {
        listeners[type] = listener as (event: Event) => void;
      },
    });
    const event = () => ({
      type: "action",
      action: { type: "click", target: { name: "Tipo" } },
      view: { url: "https://comportarte.com/hallazgos/form" },
    });
    // Visto en producción: presionó una opción de "Tipo" y soltó en otra.
    const option = new FakeElement();
    const otherOption = new FakeElement();
    listeners.pointerdown({ target: option } as unknown as Event);
    const release = { target: otherOption } as unknown as Event;
    listeners.pointerup(release);
    expect(shouldSendRumEvent(event(), { events: [release] })).toBe(false);

    // Soltar en el ícono dentro del mismo botón sí es clic.
    const button = new FakeElement();
    const icon = new FakeElement({ control: button });
    listeners.pointerdown({ target: button } as unknown as Event);
    const releaseOnIcon = { target: icon } as unknown as Event;
    listeners.pointerup(releaseOnIcon);
    expect(shouldSendRumEvent(event(), { events: [releaseOnIcon] })).toBe(true);
    vi.unstubAllGlobals();
  });

  test("descarta clics dentro de textarea o input de texto para evitar falsos dead clicks", () => {
    vi.stubGlobal("Element", FakeElement);
    const textarea = new FakeElement({ textEntry: true });
    expect(shouldSendRumEvent(click(textarea).event, click(textarea).context)).toBe(false);
    vi.unstubAllGlobals();
  });

  test("los demás controles se envían como antes", () => {
    vi.stubGlobal("Element", FakeElement);
    const button = new FakeElement();
    expect(shouldSendRumEvent(click(button).event, click(button).context)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe("Resultado del servidor separado del clic", () => {
  test.each([
    ["/epps", "", "post", "EPP", "Guardar entrega"],
    ["/epps", "/history/42", "delete", "EPP", "Eliminar entrega"],
    ["/evidences", "/solution/42", "post", "Hallazgos", "Guardar cierre del hallazgo"],
    ["/evidences", "/process/42", "post", "Hallazgos", "Guardar inicio de atención"],
    ["/evidences", "/reassign/42", "patch", "Hallazgos", "Guardar responsables"],
    ["/evidences", "/add/comment/42", "post", "Hallazgos", "Publicar comentario"],
    [
      "/catalogs",
      "/gemba-walk-zones/42/activate",
      "patch",
      "Gemba Walk / Zonas",
      "Reactivar registro",
    ],
    ["/users", "/42", "patch", "Usuarios", "Actualizar registro"],
  ])("%s %s tiene un nombre estable", (base, url, method, module, operation) => {
    expect(mutationAction(base, url, method)).toEqual({ module, operation });
  });
  test("no agrega eventos de sistema por consultas ni rutas desconocidas", () => {
    expect(mutationAction("/epps", "", "get")).toBeUndefined();
    expect(mutationAction("/unknown", "/42", "post")).toBeUndefined();
    expect(mutationAction("/auth", "/check-token-restore-password", "post")).toBeUndefined();
  });
  test("rumActions no importa @openobserve/browser-rum de forma estática y tolera llamarse sin registro", () => {
    const source = readFileSync(resolve("app/_shared/utils/rumActions.ts"), "utf8");
    expect(source).not.toMatch(/^\s*import\b.*@openobserve\/browser-rum/m);
    registerRumInstance(null);
    expect(() => trackSystemResult("/epps", "", "post", "success", 201)).not.toThrow();
  });
  test("registra éxito, fallo y replay sin incluir cuerpos, nombres o IDs", () => {
    const addAction = vi.fn();
    registerRumInstance({ addAction });
    trackSystemResult("/epps", "", "post", "success", 201, true);
    trackSystemResult("/evidences", "/solution/123", "post", "error", 500);
    expect(addAction).toHaveBeenNthCalledWith(
      1,
      "EPP · Guardar entrega · Confirmado por servidor",
      {
        ui_module: "EPP",
        operation: "Guardar entrega",
        result: "success",
        http_status: 201,
        replayed: true,
      },
    );
    expect(addAction).toHaveBeenNthCalledWith(
      2,
      "Hallazgos · Guardar cierre del hallazgo · Intento fallido",
      {
        ui_module: "Hallazgos",
        operation: "Guardar cierre del hallazgo",
        result: "error",
        http_status: 500,
        replayed: false,
      },
    );
    registerRumInstance(null);
  });
  test("un fallo de telemetría no interrumpe la operación del usuario", () => {
    registerRumInstance({
      addAction: () => {
        throw new Error("RUM unavailable");
      },
    });
    expect(() => trackSystemResult("/epps", "", "post", "success", 201)).not.toThrow();
    registerRumInstance(null);
  });
});

describe("Acciones de tabla en el RUM (instancia registrada al iniciar)", () => {
  test("filas por página y orden, con su contexto", () => {
    const addAction = vi.fn();
    registerRumInstance({ addAction });
    trackRowsPerPageChange("users", 10, 25);
    trackSortChange("zones", { orderBy: "name", order: "asc" }, { orderBy: "id", order: "desc" });
    expect(addAction).toHaveBeenNthCalledWith(1, "filas_por_pagina", {
      tabla: "users",
      filas: "25",
      anterior: "10",
    });
    expect(addAction).toHaveBeenNthCalledWith(2, "orden_tabla", {
      tabla: "zones",
      columna: "id",
      direccion: "desc",
      anterior: "name:asc",
    });
    registerRumInstance(null);
  });

  test("sin RUM o con fallo del monitoreo no afecta la tabla", () => {
    registerRumInstance(null);
    expect(() => trackRowsPerPageChange("users", 10, 25)).not.toThrow();
    registerRumInstance({
      addAction: () => {
        throw new Error("RUM unavailable");
      },
    });
    expect(() => trackRowsPerPageChange("users", 10, 25)).not.toThrow();
    expect(() =>
      trackSortChange("zones", { orderBy: "name", order: "asc" }, { orderBy: "id", order: "desc" }),
    ).not.toThrow();
    registerRumInstance(null);
  });
});

import { constants } from "@constants";
import { contextualActionName, rumModule } from "./rumActionNames";
import { isClickableControl, isTextEntryElement, RUM_CONTROL_SELECTOR } from "./rumControls";

interface RumEventLike {
  type: string;
  // Otros eventos traen `action` con otra forma (p. ej. solo el id).
  action?: { target?: { name?: string }; [key: string]: unknown };
  view?: { url?: string; referrer?: string };
  resource?: { url?: string };
  error?: { resource?: { url?: string } };
  context?: Record<string, unknown>;
}

// Parámetros que son credenciales: el token de restablecer contraseña y el de
// baja de los correos anteriores. Nunca deben llegar a OpenObserve.
const SENSITIVE_PARAMS = ["token"];

/** ¿La URL lleva un token? En esas páginas no se inicia el monitoreo. */
export const hasSensitiveQuery = (search: string) => {
  const params = new URLSearchParams(search);
  return SENSITIVE_PARAMS.some((name) => params.has(name));
};

/** La URL sin tokens; si no se puede interpretar, se devuelve igual. */
export const redactUrl = (value: string) => {
  try {
    const url = new URL(value);
    if (!SENSITIVE_PARAMS.some((name) => url.searchParams.has(name))) return value;
    for (const name of SENSITIVE_PARAMS) url.searchParams.set(name, "REDACTED");
    return url.toString();
  } catch {
    return value;
  }
};

const redactEventUrls = (event: RumEventLike) => {
  if (event.view?.url) event.view.url = redactUrl(event.view.url);
  if (event.view?.referrer) event.view.referrer = redactUrl(event.view.referrer);
  if (event.resource?.url) event.resource.url = redactUrl(event.resource.url);
  if (event.error?.resource?.url) event.error.resource.url = redactUrl(event.error.resource.url);
};

export interface NavigatorLike {
  userAgent: string;
  webdriver?: boolean;
  userAgentData?: { brands?: { brand: string }[] };
}

const BOT_USER_AGENT =
  /bot|crawl|spider|slurp|lighthouse|headlesschrome|google-inspectiontool|facebookexternalhit/i;

/**
 * Rastreadores (Googlebot, Bingbot...), Lighthouse y navegadores
 * automatizados ejecutan el JS y aparecían como sesiones "rebotadas" sin
 * usuario; no se monitorean para que las métricas sean solo de personas.
 * Algunos bots disfrazan `userAgent` pero no las "brands" de Client Hints,
 * donde Chrome headless se sigue reportando como "HeadlessChrome".
 */
export const isBotNavigator = (nav: NavigatorLike) =>
  !!nav.webdriver ||
  BOT_USER_AGENT.test(nav.userAgent) ||
  !!nav.userAgentData?.brands?.some(({ brand }) => /headless/i.test(brand));

const LOCAL_HOSTNAME =
  /^(localhost|.*\.localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|::1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/i;

/**
 * Nada de una máquina local llega a OpenObserve: ni `next start` con
 * variables de producción en localhost, ni al abrir la app desde otro
 * equipo de la red (192.168.x.x, 10.x.x.x, 172.16-31.x.x).
 */
export const isLocalHostname = (hostname: string) => LOCAL_HOSTNAME.test(hostname);

/** Verificación de sesión con la que arranca cada página (sessionLoader). */
export const SESSION_CHECK_PATH = "/users/get-information-current-user";

/**
 * Llamadas a la API que llevan `traceparent` (enlace con la traza del
 * servidor). La verificación de sesión no: esa cabecera obliga al navegador
 * a un preflight OPTIONS, que viaja sin cookies por otra conexión, y ninguna
 * página pinta hasta que la sesión responde. RUM: ~300 ms de mediana (hasta
 * 1 s) antes de la petición real en cada primera carga.
 */
export const isTracedApiUrl = (url: string, apiOrigin: string) =>
  url.startsWith(apiOrigin) && !url.split(/[?#]/)[0].endsWith(SESSION_CHECK_PATH);

// El SDK nombra el clic con el elemento del pointerdown, pero a `beforeSend`
// le pasa el pointerup. Si se presiona en un elemento y se suelta en otro, el
// navegador manda el clic al contenedor común, no al control: no es un clic.
// Así llegaron "Hallazgos · Filtros" (presionó bajo el botón y soltó encima)
// y "Hallazgos · Tipo" (presionó una opción y soltó 124 px arriba, en otra)
// como clics sin respuesta. Se guarda dónde empezó cada clic.
const pressTargets = new WeakMap<Event, EventTarget | null>();
let lastPressTarget: EventTarget | null = null;

const asElement = (target: EventTarget | null | undefined) =>
  typeof Element !== "undefined" && target instanceof Element ? target : undefined;

/** Se llama una vez, antes de iniciar el RUM. */
export const trackPressTargets = (target: Pick<EventTarget, "addEventListener">) => {
  const capture = { capture: true, passive: true };
  target.addEventListener(
    "pointerdown",
    (event) => {
      lastPressTarget = event.target;
    },
    capture,
  );
  target.addEventListener(
    "pointerup",
    (event) => {
      pressTargets.set(event, lastPressTarget);
    },
    capture,
  );
};

/**
 * `beforeSend` del RUM: quita los tokens de las URLs de todo evento, y los
 * trazos de una firma no son interacciones: se descartan para que no marquen
 * la sesión como "frustrada" (rage click).
 */
export const shouldSendRumEvent = (event: RumEventLike, context?: unknown) => {
  redactEventUrls(event);
  if (event.type !== "action") return true;
  const name = event.action?.target?.name;
  if (name === constants.rum.ignoredClickName) return false;
  if (event.action?.type === "custom") return true;
  // Keep meaningful dead/rage clicks on controls, not clicks on page whitespace.
  const released = (context as { events?: Event[] } | undefined)?.events?.[0];
  const target =
    released && pressTargets.has(released) ? pressTargets.get(released) : released?.target;
  const element = asElement(target);
  if (event.action?.type === "click" && element && isTextEntryElement(element)) return false;
  const closest = element?.closest(RUM_CONTROL_SELECTOR);
  const control = closest && isClickableControl(closest) ? closest : null;
  if (event.action?.type === "click" && element && !control) return false;
  // Se soltó fuera del control donde se presionó: arrastre, no clic.
  const releasedOn = asElement(released?.target);
  if (event.action?.type === "click" && control && releasedOn && !control.contains(releasedOn)) {
    return false;
  }
  // Clickable rows/maps must not override nested buttons: a row's "Eliminar"
  // is a different action from "Ver detalle".
  const actionName = control?.getAttribute("data-rum-action") ?? name;
  if (actionName && event.action?.target && event.view?.url) {
    const surface = element?.closest("[data-rum-scope]")?.getAttribute("data-rum-scope");
    event.action.target.name = contextualActionName(
      surface ? `${surface} · ${actionName}` : actionName,
      event.view.url,
    );
    event.context = {
      ...event.context,
      ui_module: rumModule(event.view.url),
      ...(surface && { ui_surface: surface }),
    };
  }
  return true;
};

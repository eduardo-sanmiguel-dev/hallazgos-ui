import axios, { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import { ApiErrorBody, ParsedApiError, parseApiError } from "./apiError";
import { notifySessionEnded } from "./sessionEvents";
import { trackSystemResult } from "@shared/utils/rumActions";

// Tiempos límite: subir una foto de hasta 2 MB con señal 3G lenta; el resto,
// 30 s. Las descargas (Excel, PDF) arman el archivo en el servidor y tardan
// más.
export const UPLOAD_TIMEOUT_MS = 90_000;
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DOWNLOAD_TIMEOUT_MS = 120_000;

// "Tu envío anterior todavía se está procesando": se reintenta solo.
const IN_PROGRESS_RETRY_MS = 3_000;
const IN_PROGRESS_MAX_RETRIES = 5;
// Microcortes de Wi-Fi en planta en lecturas GET: 1 reintento silencioso antes
// de mostrar el aviso de error.
const GET_NETWORK_RETRY_MS = 600;
const GET_NETWORK_MAX_RETRIES = 1;

export const IDEMPOTENCY_HEADER = "Idempotency-Key";

/** Header de idempotencia; sin clave, una nueva para esta llamada. */
export const idempotencyHeaders = (key?: string) => ({
  [IDEMPOTENCY_HEADER]: key ?? uuidv4(),
});

/**
 * Respuesta de un envío con clave de idempotencia. `replayed`: el API ya lo
 * había procesado con esa clave (borrador reenviado, reintento tras un corte)
 * y devolvió aquel resultado sin guardar otra vez.
 */
export interface SubmitResult<T> {
  data: T;
  replayed: boolean;
}

export const submitResult = <T>({ data, headers }: AxiosResponse<T>): SubmitResult<T> => ({
  data,
  replayed: headers["idempotent-replayed"] === "true",
});

interface IAxiosWrapperProps {
  baseURL: string;
}

type RetryableConfig = InternalAxiosRequestConfig & {
  inProgressRetries?: number;
  getRetries?: number;
  quiet?: boolean;
};

/**
 * Consulta de fondo que no debe avisar si falla (p. ej. el conteo que
 * acompaña un aviso de éxito): la pantalla decide qué hacer. La sesión
 * vencida sí se avisa.
 */
export const QUIET = { quiet: true } as const;

/** El error ya se mostró (interceptor): `handleErrorResponse` no repite. */
const NOTIFIED = Symbol("notified");

const markNotified = (error: unknown) => {
  if (error && typeof error === "object") {
    (error as Record<symbol, boolean>)[NOTIFIED] = true;
  }
};

const isNotified = (error: unknown) => !!(error as Record<symbol, boolean> | undefined)?.[NOTIFIED];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isLoginPage = () => typeof window !== "undefined" && window.location.pathname === "/";

// Consultas (GET) que fallan casi a la vez (p. ej. los catálogos de un
// formulario con el servidor caído) se agrupan en un solo aviso que dice
// cuántas fueron. Los errores al guardar se siguen mostrando uno por uno.
const QUERY_GROUP_WINDOW_MS = 4_000;
const queryErrorGroups = new Map<string, { count: number; at: number }>();

// En un error del servidor la referencia cambia en cada respuesta: se agrupan
// por tipo; los demás, por tipo y mensaje.
const queryGroupKey = (parsed: ParsedApiError) =>
  [parsed.kind, parsed.title, parsed.kind === "server" ? "" : parsed.message]
    .filter(Boolean)
    .join("|");

/** Aviso con el título del tipo de error (antes "¡ Atención !" para todo). */
export const notifyApiError = (
  parsed: ParsedApiError,
  { isQuery = false }: { isQuery?: boolean } = {},
) => {
  const ref = parsed.ref;
  // Uno solo aunque fallen varias consultas a la vez sin conexión.
  let id: string | undefined = parsed.kind === "offline" ? "api-offline" : undefined;
  let description = parsed.message;

  if (isQuery && !id) {
    const key = queryGroupKey(parsed);
    const now = Date.now();
    const last = queryErrorGroups.get(key);
    const count = last && now - last.at < QUERY_GROUP_WINDOW_MS ? last.count + 1 : 1;
    queryErrorGroups.set(key, { count, at: now });
    id = `api-query:${key}`;
    if (count > 1) description = `${parsed.message} (${count} consultas)`;
  }

  toast.error(parsed.title, {
    id,
    description,
    duration: parsed.kind === "server" ? 15_000 : 7_000,
    ...(ref && {
      action: {
        label: "Copiar referencia",
        onClick: () => {
          navigator.clipboard?.writeText(ref).catch(() => undefined);
        },
      },
    }),
  });
};

// Tiempo máximo esperando respuesta al aviso de "Reintentar" tras un corte de
// red: evita que un diálogo quede bloqueado en `isSaving = true` indefinidamente.
export const RETRY_OFFER_TIMEOUT_MS = 30_000;

/**
 * Sin conexión o tiempo agotado al guardar: el aviso trae "Reintentar", que
 * reenvía la misma petición (mismo FormData con la foto y misma clave de
 * idempotencia), y "Cancelar" para destrabar el formulario de inmediato.
 * Si el aviso se cierra o vence el tiempo límite, se rechaza para no dejar
 * el modal bloqueado en `isSaving = true`.
 */
const offerRetry = (
  instance: AxiosInstance,
  config: InternalAxiosRequestConfig,
  error: AxiosError,
  parsed: ParsedApiError,
) =>
  new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let toastId: string | number | undefined;

    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const rejectOnce = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (toastId !== undefined) toast.dismiss(toastId);
      markNotified(error);
      reject(error);
    };

    const retryOnce = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (toastId !== undefined) toast.dismiss(toastId);
      instance.request(config).then(resolve, reject);
    };

    toastId = toast.error(parsed.title, {
      description: parsed.message,
      duration: RETRY_OFFER_TIMEOUT_MS,
      closeButton: true,
      action: {
        label: "Reintentar",
        onClick: retryOnce,
      },
      cancel: {
        label: "Cancelar",
        onClick: rejectOnce,
      },
      onDismiss: rejectOnce,
      onAutoClose: rejectOnce,
    });

    // Respaldo por si el toast no dispara onAutoClose/onDismiss (p. ej. sin DOM).
    timer = setTimeout(rejectOnce, RETRY_OFFER_TIMEOUT_MS + 1_000);
  });

/** Mutaciones que se pueden repetir sin duplicar: con clave o no-POST. */
const canRetry = (config?: InternalAxiosRequestConfig) => {
  if (!config) return false;
  const method = (config.method ?? "get").toLowerCase();
  if (method === "get") return false;
  return method !== "post" || !!config.headers?.get?.(IDEMPOTENCY_HEADER);
};

const handleError = async (instance: AxiosInstance, error: AxiosError<ApiErrorBody>) => {
  if (axios.isCancel(error)) throw error;

  const parsed = parseApiError(error);
  const config = error.config as RetryableConfig | undefined;

  if (parsed.kind === "session" && !isLoginPage()) {
    notifySessionEnded();
    markNotified(error);
    throw error;
  }

  if (config?.quiet) throw error;

  if (parsed.kind === "inProgress" && config) {
    const retries = config.inProgressRetries ?? 0;
    if (retries < IN_PROGRESS_MAX_RETRIES) {
      toast.loading(parsed.title, {
        id: "api-in-progress",
        description: "Esperando la confirmación del envío anterior…",
      });
      await sleep(IN_PROGRESS_RETRY_MS);
      config.inProgressRetries = retries + 1;
      try {
        return await instance.request(config);
      } finally {
        toast.dismiss("api-in-progress");
      }
    }
  }

  const method = (config?.method ?? "get").toLowerCase();
  if (
    method === "get" &&
    !error.response &&
    (parsed.kind === "offline" || parsed.kind === "timeout") &&
    config &&
    (config.getRetries ?? 0) < GET_NETWORK_MAX_RETRIES
  ) {
    config.getRetries = (config.getRetries ?? 0) + 1;
    await sleep(GET_NETWORK_RETRY_MS);
    return instance.request(config);
  }

  if ((parsed.kind === "offline" || parsed.kind === "timeout") && canRetry(config)) {
    return offerRetry(instance, config!, error, parsed);
  }

  notifyApiError(parsed, {
    isQuery: method === "get",
  });
  markNotified(error);
  throw error;
};

/**
 * Para pantallas que encadenan `.catch(handleErrorResponse)`: muestra el error
 * si el interceptor no lo mostró ya, y lo vuelve a rechazar.
 */
export const handleErrorResponse = (error: AxiosError<ApiErrorBody>) => {
  if (!isNotified(error)) {
    const parsed = parseApiError(error);

    if (parsed.kind === "session" && !isLoginPage()) {
      notifySessionEnded();
    } else {
      notifyApiError(parsed);
    }
    markNotified(error);
  }

  return Promise.reject(error);
};

const timeoutFor = (config: InternalAxiosRequestConfig) => {
  if (config.data instanceof FormData) return UPLOAD_TIMEOUT_MS;
  if (config.responseType === "blob" || config.responseType === "arraybuffer")
    return DOWNLOAD_TIMEOUT_MS;
  return DEFAULT_TIMEOUT_MS;
};

/**
 * Cabeceras por defecto de una petición API. Solo fija `Content-Type: application/json`
 * cuando hay cuerpo y no es `FormData`, evitando preflights `OPTIONS` innecesarios
 * en peticiones `GET`/`HEAD`/`DELETE` sin cuerpo.
 */
export const applyRequestHeaders = <T extends { headers: Record<string, unknown>; data?: unknown }>(
  config: T,
): T => {
  config.headers["Accept"] = "application/json";
  // Con FormData (fotos) el navegador pone multipart con su boundary; con
  // JSON forzado, axios convertiría el FormData a JSON. En GET sin cuerpo,
  // fijar Content-Type dispararía un preflight OPTIONS cross-origin.
  if (config.data !== undefined && !(config.data instanceof FormData)) {
    config.headers["Content-Type"] = "application/json";
  }
  return config;
};

export default function axiosWrapper({ baseURL }: IAxiosWrapperProps): AxiosInstance {
  const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL + baseURL,
  });

  api.interceptors.request.use((config: InternalAxiosRequestConfig<any>) => {
    applyRequestHeaders(config);

    config.withCredentials = true;
    config.timeout = config.timeout || timeoutFor(config);

    return config;
  });

  api.interceptors.response.use(
    (response) => {
      trackSystemResult(
        baseURL,
        response.config.url ?? "",
        response.config.method ?? "get",
        "success",
        response.status,
        response.headers["idempotent-replayed"] === "true",
      );
      return response;
    },
    (error: AxiosError<ApiErrorBody>) => {
      if (!axios.isCancel(error) && parseApiError(error).kind !== "inProgress") {
        trackSystemResult(
          baseURL,
          error.config?.url ?? "",
          error.config?.method ?? "get",
          "error",
          error.response?.status,
        );
      }
      return handleError(api, error);
    },
  );

  return api;
}

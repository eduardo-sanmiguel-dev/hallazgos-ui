import { rowsPerPageActionContext } from "@shared/utils/pagination";
import { sortActionContext, type SortState } from "@shared/utils/tableSort";
import { mutationAction } from "./rumActionNames";

export interface RumActionClient {
  addAction: (name: string, context?: Record<string, unknown>) => void;
}

// Registro diferido: `app/observability.ts` registra la instancia real tras su
// `import("@openobserve/browser-rum")` dinámico, evitando que ~139 KB del SDK
// entren al entry bundle en desarrollo, bots o antes de inicializar RUM.
let rumInstance: RumActionClient | null = null;

export const registerRumInstance = (rum: RumActionClient | null) => {
  rumInstance = rum;
};

export const trackSystemResult = (
  baseURL: string,
  url: string,
  method: string,
  result: "success" | "error",
  status?: number,
  replayed = false,
) => {
  try {
    const action = mutationAction(baseURL, url, method);
    if (!action) return;
    rumInstance?.addAction(
      `${action.module} · ${action.operation} · ${result === "success" ? "Confirmado por servidor" : "Intento fallido"}`,
      {
        ui_module: action.module,
        operation: action.operation,
        result,
        ...(status !== undefined && { http_status: status }),
        replayed,
      },
    );
  } catch {
    // Observability must never change the outcome of the user's operation.
  }
};

/**
 * Registra en el RUM el tamaño de página elegido (el clic en la opción del
 * selector no queda con nombre). Sin RUM iniciado (desarrollo, bots) no hace
 * nada; un fallo del monitoreo nunca afecta la tabla.
 */
export const trackRowsPerPageChange = (table: string, previous: number, rowsPerPage: number) => {
  try {
    rumInstance?.addAction(
      "filas_por_pagina",
      rowsPerPageActionContext(table, previous, rowsPerPage),
    );
  } catch {
    // Sin monitoreo: no hay nada que registrar.
  }
};

/**
 * Cambio de orden de una tabla (encabezado o barra de filtros): qué columnas
 * se usan para ordenar. Igual que filas por página, un fallo del monitoreo
 * nunca afecta la tabla.
 */
export const trackSortChange = (table: string, previous: SortState, next: SortState) => {
  try {
    rumInstance?.addAction("orden_tabla", sortActionContext(table, previous, next));
  } catch {
    // Sin monitoreo: no hay nada que registrar.
  }
};

import { useEffect } from "react";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { DashboardService } from "@services/dashboard.service";

import type { DashboardFilters } from "./DashboardFiltersBar";

// La consulta solo usa planta, fechas y filtros (no el atajo del periodo).
type SummaryFilters = Pick<
  DashboardFilters,
  | "manufacturingPlantId"
  | "startDate"
  | "endDate"
  | "areaIds"
  | "responsibleIds"
  | "mainTypeIds"
  | "states"
>;

/** Planta y periodo completos: sin ellos no se consulta ninguna gráfica. */
export const hasCompleteFilters = (filters: SummaryFilters) =>
  !!filters.manufacturingPlantId && !!filters.startDate && !!filters.endDate;

/** Parámetros de las consultas del dashboard (las listas vacías no se envían). */
const queryParams = (filters: SummaryFilters) => ({
  manufacturingPlantId: filters.manufacturingPlantId,
  startDate: filters.startDate,
  endDate: filters.endDate,
  ...(filters.states.length > 0 && { states: filters.states }),
  ...(filters.areaIds.length > 0 && { areaIds: filters.areaIds }),
  ...(filters.responsibleIds.length > 0 && {
    responsibleIds: filters.responsibleIds,
  }),
  ...(filters.mainTypeIds.length > 0 && {
    mainTypeIds: filters.mainTypeIds,
  }),
});

export type DashboardQueryParams = ReturnType<typeof queryParams>;

/**
 * Datos de una gráfica con los filtros del dashboard: ["dashboard", name,
 * parámetros]. Sin planta y periodo no se consulta (data undefined). Al
 * cambiar un filtro se conserva el resultado anterior hasta tener el nuevo,
 * para no vaciar la gráfica.
 */
export const useDashboardQuery = <T>(
  name: string,
  fetcher: (params: DashboardQueryParams, signal?: AbortSignal) => Promise<T>,
  filters: SummaryFilters,
  extraEnabled = true,
) => {
  const params = queryParams(filters);
  const enabled = extraEnabled && hasCompleteFilters(filters);

  const query = useQuery({
    queryKey: ["dashboard", name, params],
    queryFn: ({ signal }) => fetcher(params, signal),
    enabled,
    placeholderData: keepPreviousData,
  });

  // Filtros incompletos: sin datos (antes la gráfica se vaciaba igual).
  return enabled ? query : { ...query, data: undefined };
};

// Hallazgos por estatus con los filtros del dashboard. Es la gráfica de
// estatus y, con su total, decide el estado de la pantalla (sin hallazgos o
// error: un solo aviso en lugar de uno por gráfica). Una sola petición: la
// gráfica y la página comparten la caché.
export const useDashboardSummary = (filters: SummaryFilters, enabled = true) =>
  useDashboardQuery("status-by-filters", DashboardService.findStatusByFilters, filters, enabled);

/**
 * Consulta de cada gráfica (nombre de su llave → servicio). Una sola lista
 * para las gráficas y para la precarga: así la llave es siempre la misma.
 */
export const DASHBOARD_CHART_QUERIES = {
  areas: DashboardService.findAreasByFilters,
  "main-types": DashboardService.findMainTypesByFilters,
  "solid-gauge-kpi": DashboardService.findSolidGaugeKpiByFilters,
  "priority-intervention": DashboardService.findPriorityInterventionByFilters,
  "risk-level": DashboardService.findRiskLevelByFilters,
  "area-range-line": DashboardService.findAreaRangeLineByFilters,
  "packed-bubble": DashboardService.findPackedBubbleByFilters,
  sankey: DashboardService.findSankeyByFilters,
  "assigned-responsibles": DashboardService.findAssignedResponsiblesByFilters,
} as const;

export type DashboardChartName = keyof typeof DASHBOARD_CHART_QUERIES;

// Gráficas visibles arriba del pliegue junto al resumen (StatusChart usa el
// resumen; AreasChart se precarga en paralelo). Las de abajo del pliegue se
// cargan bajo demanda al acercarse al viewport (LazyChart) para no saturar la
// red móvil con 9 consultas simultáneas al abrir el dashboard.
const ABOVE_THE_FOLD_PREFETCH: readonly DashboardChartName[] = ["areas"];
const PROJECTION_CHARTS = new Set<DashboardChartName>(["solid-gauge-kpi", "area-range-line"]);

/** Respuesta de la consulta de la gráfica `N`. */
type ChartData<N extends DashboardChartName> = Awaited<
  ReturnType<(typeof DASHBOARD_CHART_QUERIES)[N]>
>;

/** Datos de una gráfica con los filtros del dashboard. */
export const useDashboardChart = <N extends DashboardChartName>(name: N, filters: SummaryFilters) =>
  useDashboardQuery<ChartData<N>>(
    name,
    DASHBOARD_CHART_QUERIES[name] as (
      params: DashboardQueryParams,
      signal?: AbortSignal,
    ) => Promise<ChartData<N>>,
    filters,
  );

/**
 * Precarga solo las gráficas visibles arriba del pliegue junto con el resumen
 * (y omite las de proyección cuando están ocultas por filtros). Las gráficas
 * bajo el pliegue se cargan cuando `LazyChart` se acerca al viewport o al
 * exportar el PDF.
 */
export const usePrefetchDashboardCharts = (
  filters: SummaryFilters,
  enabled: boolean,
  options?: { skipProjectionCharts?: boolean },
) => {
  const queryClient = useQueryClient();
  const skipProjectionCharts = options?.skipProjectionCharts ?? false;
  const active = enabled && hasCompleteFilters(filters);
  // Llave estable: los filtros llegan como objeto nuevo en cada render.
  const paramsKey = JSON.stringify(queryParams(filters));

  useEffect(() => {
    if (!active) return;
    const params = JSON.parse(paramsKey) as DashboardQueryParams;
    for (const name of ABOVE_THE_FOLD_PREFETCH) {
      if (skipProjectionCharts && PROJECTION_CHARTS.has(name)) continue;
      const fetchChart = DASHBOARD_CHART_QUERIES[name] as (
        params: DashboardQueryParams,
        signal?: AbortSignal,
      ) => Promise<unknown>;
      void queryClient.prefetchQuery({
        queryKey: ["dashboard", name, params],
        queryFn: ({ signal }) => fetchChart(params, signal),
      });
    }
  }, [queryClient, active, paramsKey, skipProjectionCharts]);
};

import axiosWrapper from "./axiosWrapper";
import {
  BiEppEmployeeDetail,
  BiEppOutOfRange,
  BusinessIntelligenceEpp,
  User,
  ResponseDashboardAssignedResponsiblesByFilters,
  ResponseDashboardHistoricalByMonth,
  ResponseDashboardPriorityInterventionByFilters,
  ResponseDashboardRiskLevelByFilters,
  ResponseDashboardPackedBubbleByFilters,
  ResponseDashboardAreaRangeLineByFilters,
  ResponseDashboardHeatmapByFilters,
  ResponseDashboardSankeyByFilters,
  ResponseDashboardSolidGaugeKpiByFilters,
  ResponseDashboardGroupedByFilters,
  ResponseDashboardStatusByFilters,
} from "@interfaces";

const api = axiosWrapper({
  baseURL: "/dashboard",
});

interface DashboardFilterParams {
  manufacturingPlantId: string;
  startDate: string;
  endDate: string;
  areaIds?: string[];
  responsibleIds?: string[];
  mainTypeIds?: string[];
  states?: string[];
}

const buildDashboardParams = ({
  manufacturingPlantId,
  startDate,
  endDate,
  areaIds,
  responsibleIds,
  mainTypeIds,
  states,
}: DashboardFilterParams) => ({
  manufacturingPlantId,
  startDate,
  endDate,
  ...(areaIds && areaIds.length > 0 && { areaIds: areaIds.join(",") }),
  ...(responsibleIds &&
    responsibleIds.length > 0 && {
      responsibleIds: responsibleIds.join(","),
    }),
  ...(states && states.length > 0 && { states: states.join(",") }),
  ...(mainTypeIds &&
    mainTypeIds.length > 0 && {
      mainTypeIds: mainTypeIds.join(","),
    }),
});

const findStatusByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardStatusByFilters>("/status-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

const findPriorityInterventionByFilters = async (
  filters: DashboardFilterParams,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<ResponseDashboardPriorityInterventionByFilters>(
    "/priority-intervention-by-filters",
    { params: buildDashboardParams(filters), signal },
  );
  return data;
};

const findRiskLevelByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardRiskLevelByFilters>("/risk-level-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

const findAreasByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardGroupedByFilters>("/areas-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

const findMainTypesByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardGroupedByFilters>("/main-types-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

const findResponsiblesByFilters = async (
  {
    manufacturingPlantId,
    startDate,
    endDate,
    areaIds,
    mainTypeIds,
    states,
  }: {
    manufacturingPlantId: string;
    startDate: string;
    endDate: string;
    areaIds: string[];
    mainTypeIds?: string[];
    states?: string[];
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<User[]>("/responsibles-by-filters", {
    params: {
      manufacturingPlantId,
      startDate,
      endDate,
      areaIds: areaIds.join(","),
      ...(states && states.length > 0 && { states: states.join(",") }),
      ...(mainTypeIds &&
        mainTypeIds.length > 0 && {
          mainTypeIds: mainTypeIds.join(","),
        }),
    },
    signal,
  });
  return data;
};

const findAssignedResponsiblesByFilters = async (
  filters: DashboardFilterParams,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<ResponseDashboardAssignedResponsiblesByFilters>(
    "/assigned-responsibles-by-filters",
    { params: buildDashboardParams(filters), signal },
  );
  return data;
};

const findHistoricalByMonth = async (signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardHistoricalByMonth>("/historical-by-month", {
    signal,
  });
  return data;
};

const findSankeyByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardSankeyByFilters>("/sankey-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

const findPackedBubbleByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardPackedBubbleByFilters>(
    "/packed-bubble-by-filters",
    { params: buildDashboardParams(filters), signal },
  );
  return data;
};

const findSolidGaugeKpiByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardSolidGaugeKpiByFilters>(
    "/solid-gauge-kpi-by-filters",
    { params: buildDashboardParams(filters), signal },
  );
  return data;
};

const findAreaRangeLineByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardAreaRangeLineByFilters>(
    "/area-range-line-by-filters",
    { params: buildDashboardParams(filters), signal },
  );
  return data;
};

const findHeatmapByFilters = async (filters: DashboardFilterParams, signal?: AbortSignal) => {
  const { data } = await api.get<ResponseDashboardHeatmapByFilters>("/heatmap-by-filters", {
    params: buildDashboardParams(filters),
    signal,
  });
  return data;
};

/** Planta y periodo (DD/MM/YYYY) del análisis de datos EPP. */
interface BiEppQuery {
  manufacturingPlantId: string;
  startDate: string;
  endDate: string;
}

const findBusinessIntelligenceEpp = async (params: BiEppQuery, signal?: AbortSignal) => {
  const { data } = await api.get<BusinessIntelligenceEpp>(`/business-intelligence/epp`, {
    params,
    signal,
  });
  return data;
};

const findBusinessIntelligenceEppOutOfRange = async (params: BiEppQuery, signal?: AbortSignal) => {
  const { data } = await api.get<BiEppOutOfRange>(`/business-intelligence/epp/out-of-range`, {
    params,
    signal,
  });
  return data;
};

const findBusinessIntelligenceEppEmployee = async (
  { employeeId, ...params }: BiEppQuery & { employeeId: number },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<BiEppEmployeeDetail>(
    `/business-intelligence/epp/employees/${employeeId}`,
    { params, signal },
  );
  return data;
};

export const DashboardService = {
  findHistoricalByMonth,
  findSankeyByFilters,
  findPackedBubbleByFilters,
  findSolidGaugeKpiByFilters,
  findAreaRangeLineByFilters,
  findHeatmapByFilters,
  findAssignedResponsiblesByFilters,
  findAreasByFilters,
  findMainTypesByFilters,
  findResponsiblesByFilters,
  findStatusByFilters,
  findPriorityInterventionByFilters,
  findRiskLevelByFilters,
  findBusinessIntelligenceEpp,
  findBusinessIntelligenceEppOutOfRange,
  findBusinessIntelligenceEppEmployee,
};

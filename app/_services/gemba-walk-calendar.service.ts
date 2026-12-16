import axiosWrapper, { idempotencyHeaders } from "./axiosWrapper";
import { GembaWalkCalendar } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

// scheduledAt / startDate / endDate viajan en ISO 8601 con zona (toISOString).
interface PayloadCreate {
  events: {
    gembaWalkZoneId: number;
    scheduledAt: string;
    isAdditional: boolean;
  }[];
}

interface PayloadUpdate {
  events: {
    id: number;
    gembaWalkZoneId?: number;
    scheduledAt?: string;
    isAdditional?: boolean;
  }[];
}

const api = axiosWrapper({
  baseURL: "/gemba-walk/calendar",
});

const create = async (payload: PayloadCreate, options?: { idempotencyKey?: string }) => {
  const { data } = await api.post<GembaWalkCalendar[]>("", payload, {
    headers: idempotencyHeaders(options?.idempotencyKey),
  });
  return data;
};

const findAll = async (
  filters: {
    manufacturingPlantId?: string;
    gembaWalkZoneId?: string;
    startDate?: string;
    endDate?: string;
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<GembaWalkCalendar[]>("", {
    params: {
      ...(filters?.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
      ...(filters?.gembaWalkZoneId && {
        gembaWalkZoneId: filters.gembaWalkZoneId,
      }),
      ...(filters?.startDate && {
        startDate: filters.startDate,
      }),
      ...(filters?.endDate && {
        endDate: filters.endDate,
      }),
    },
    signal,
  });
  return data;
};

const update = async (payload: PayloadUpdate) => {
  const { data } = await api.patch<GembaWalkCalendar[]>("", payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<GembaWalkCalendar>(`/${id}`);
  return data;
};

// Igual que findAll, pero paginado en la BD (page 1-based).
// Los filtros vacíos no se envían.
const findAllPaginated = async (
  {
    page,
    limit,
    orderBy,
    order,
    ...filters
  }: {
    page: number;
    limit: number;
    [key: string]: string | number | undefined;
  } & SortQuery,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<{ data: GembaWalkCalendar[]; count: number }>("", {
    params: {
      includeInactive: true,
      page,
      limit,
      ...sortQueryParams({ orderBy, order }),
      ...Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value !== "" && value !== undefined),
      ),
    },
    signal,
  });
  return data;
};

export const GembaWalkCalendarService = {
  findAllPaginated,
  create,
  findAll,
  update,
  remove,
};

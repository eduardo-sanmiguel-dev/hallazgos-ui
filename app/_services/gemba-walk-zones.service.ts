import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import axiosWrapper from "./axiosWrapper";
import { GembaWalkZone } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

interface Payload {
  manufacturingPlantId: number;
  nameZone: string;
  nameLocation: string;
}

const api = axiosWrapper({
  baseURL: "/gemba-walk/zones",
});

const create = async (payload: Payload) => {
  const { data } = await api.post<GembaWalkZone>("", payload);
  return data;
};

const findAll = async (
  filters: {
    nameZone?: string;
    nameLocation?: string;
    manufacturingPlantId?: string;
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<GembaWalkZone[]>("", {
    params: {
      ...(filters?.nameZone && {
        nameZone: filters.nameZone,
      }),
      ...(filters?.nameLocation && {
        nameLocation: filters.nameLocation,
      }),
      ...(filters?.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
    },
    signal,
  });
  return data;
};

const findOne = async (id: number, signal?: AbortSignal) => {
  const { data } = await api.get<GembaWalkZone>(`/${id}`, { signal });
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<GembaWalkZone>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<GembaWalkZone>(`/${id}`);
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
  const { data } = await api.get<{ data: GembaWalkZone[]; count: number }>("", {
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

export const GembaWalkZonesService = {
  findAllPaginated,
  create: withCatalogInvalidation(create, "gembaWalkZones"),
  findAll,
  findOne,
  update: withCatalogInvalidation(update, "gembaWalkZones"),
  remove: withCatalogInvalidation(remove, "gembaWalkZones"),
};

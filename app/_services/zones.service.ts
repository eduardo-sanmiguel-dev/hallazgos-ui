import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import axiosWrapper from "./axiosWrapper";
import { Zone, ZoneOption } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

interface Payload {
  name: string;
  manufacturingPlantId: number;
  areaId?: number | null;
}

const api = axiosWrapper({
  baseURL: "/zones",
});

const create = async (payload: Payload) => {
  const { data } = await api.post<Zone>("", payload);
  return data;
};

/**
 * Zonas para selectores y filtros (`view=options`): id y nombre, con id y
 * nombre de su planta y área. Con quién la creó y la planta completa eran
 * ~220 KB.
 */
const findAll = async (
  filters: {
    name?: string;
    manufacturingPlantId?: string;
    areaId?: string;
    manufacturingPlantNames?: string[];
    withArea?: boolean;
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<ZoneOption[]>("", {
    params: {
      view: "options",
      ...(filters?.name && {
        name: filters.name,
      }),
      ...(filters?.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
      ...(filters?.areaId && {
        areaId: filters.areaId,
      }),
      ...(filters?.manufacturingPlantNames && {
        manufacturingPlantNames: filters.manufacturingPlantNames,
      }),
      ...(filters?.withArea && {
        withArea: filters.withArea,
      }),
    },
    paramsSerializer: {
      indexes: null, // => manufacturingPlantNames=Planta%20Norte&manufacturingPlantNames=Planta%20Sur
    },
    signal,
  });
  return data;
};

const findOne = async (id: number, signal?: AbortSignal) => {
  const { data } = await api.get<Zone>(`/${id}`, { signal });
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<Zone>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<Zone>(`/${id}`);
  return data;
};

// Igual que findAll, pero paginado en la BD (page 1-based).
const findAllPaginated = async (
  filters: {
    name?: string;
    manufacturingPlantId?: string;
    areaId?: string;
    page: number;
    limit: number;
  } & SortQuery,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<{ data: Zone[]; count: number }>("", {
    params: {
      includeInactive: true,
      page: filters.page,
      limit: filters.limit,
      ...sortQueryParams(filters),
      ...(filters.name && { name: filters.name }),
      ...(filters.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
      ...(filters.areaId && { areaId: filters.areaId }),
    },
    signal,
  });
  return data;
};

export const ZonesService = {
  findAllPaginated,
  create: withCatalogInvalidation(create, "zones"),
  findAll,
  findOne,
  update: withCatalogInvalidation(update, "zones"),
  remove: withCatalogInvalidation(remove, "zones"),
};

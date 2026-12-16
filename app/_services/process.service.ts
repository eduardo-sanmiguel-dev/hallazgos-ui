import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import axiosWrapper from "./axiosWrapper";
import { Processes } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

interface Payload {
  name: string;
  manufacturingPlantId: number;
}

const api = axiosWrapper({
  baseURL: "/processes",
});

const create = async (payload: Payload) => {
  const { data } = await api.post<Processes>("", payload);
  return data;
};

const findAll = async (
  filters: {
    name?: string;
    manufacturingPlantId?: string;
    manufacturingPlantNames?: string[];
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<Processes[]>("", {
    params: {
      ...(filters?.name && {
        name: filters.name,
      }),
      ...(filters?.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
      ...(filters?.manufacturingPlantNames && {
        manufacturingPlantNames: filters.manufacturingPlantNames,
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
  const { data } = await api.get<Processes>(`/${id}`, { signal });
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<Processes>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<Processes>(`/${id}`);
  return data;
};

// Igual que findAll, pero paginado en la BD (page 1-based).
const findAllPaginated = async (
  filters: {
    name?: string;
    manufacturingPlantId?: string;
    page: number;
    limit: number;
  } & SortQuery,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<{ data: Processes[]; count: number }>("", {
    params: {
      includeInactive: true,
      page: filters.page,
      limit: filters.limit,
      ...sortQueryParams(filters),
      ...(filters.name && { name: filters.name }),
      ...(filters.manufacturingPlantId && { manufacturingPlantId: filters.manufacturingPlantId }),
    },
    signal,
  });
  return data;
};

export const ProcessesService = {
  findAllPaginated,
  create: withCatalogInvalidation(create, "processes"),
  findAll,
  findOne,
  update: withCatalogInvalidation(update, "processes"),
  remove: withCatalogInvalidation(remove, "processes"),
};

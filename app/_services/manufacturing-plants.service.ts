import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import axiosWrapper from "./axiosWrapper";
import { ManufacturingPlant } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

interface Payload {
  name: string;
  link: string;
  lat: number;
  lng: number;
  timeZone: string;
}

const api = axiosWrapper({
  baseURL: "/manufacturing-plants",
});

const create = async (payload: Payload) => {
  const { data } = await api.post<ManufacturingPlant>("", payload);
  return data;
};

const findAll = async (filters: { name?: string }, signal?: AbortSignal) => {
  const { data } = await api.get<ManufacturingPlant[]>("", {
    params: {
      ...(filters?.name && {
        name: filters.name,
      }),
    },
    signal,
  });
  return data;
};

const findOne = async (id: number) => {
  const { data } = await api.get<ManufacturingPlant>(`/${id}`);
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<ManufacturingPlant>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<ManufacturingPlant>(`/${id}`);
  return data;
};

// Igual que findAll, pero paginado en la BD (page 1-based).
const findAllPaginated = async (
  filters: { name?: string; page: number; limit: number } & SortQuery,
) => {
  const { data } = await api.get<{ data: ManufacturingPlant[]; count: number }>("", {
    params: {
      includeInactive: true,
      page: filters.page,
      limit: filters.limit,
      ...sortQueryParams(filters),
      ...(filters.name && { name: filters.name }),
    },
  });
  return data;
};

export const ManufacturingPlantsService = {
  findAllPaginated,
  create: withCatalogInvalidation(
    create,
    "manufacturingPlants",
    "zones",
    "processes",
    "areas",
    "gembaWalkZones",
  ),
  findAll,
  findOne,
  update: withCatalogInvalidation(
    update,
    "manufacturingPlants",
    "zones",
    "processes",
    "areas",
    "gembaWalkZones",
  ),
  remove: withCatalogInvalidation(
    remove,
    "manufacturingPlants",
    "zones",
    "processes",
    "areas",
    "gembaWalkZones",
  ),
};

import axiosWrapper from "./axiosWrapper";
import { Equipment } from "@interfaces";
import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

const api = axiosWrapper({
  baseURL: "/equipments",
});

const findAll = async (
  {
    manufacturingPlantId,
    name = "",
  }: {
    manufacturingPlantId: string;
    name?: string;
  },
  signal?: AbortSignal,
) => {
  const { data } = await api.get<Equipment[]>("", {
    params: {
      manufacturingPlantId,
      name,
    },
    signal,
  });
  return data;
};

const findOne = async (id: number, signal?: AbortSignal) => {
  const { data } = await api.get<Equipment>(`/${id}`, { signal });
  return data;
};

const create = async (payload: {
  name: string;
  deliveryFrequency?: number | null;
  manufacturingPlantId: number;
}) => {
  const { data } = await api.post<Equipment>("", payload);
  return data;
};

const update = async (
  id: number,
  payload: {
    name: string;
    deliveryFrequency?: number | null;
    manufacturingPlantId: number;
  },
) => {
  const { data } = await api.patch<Equipment>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  await api.delete<Equipment>(`/${id}`);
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
  const { data } = await api.get<{ data: Equipment[]; count: number }>("", {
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

export const EquipmentsService = {
  findAllPaginated,
  findOne,
  findAll,
  create: withCatalogInvalidation(create, "equipments"),
  update: withCatalogInvalidation(update, "equipments"),
  remove: withCatalogInvalidation(remove, "equipments"),
};

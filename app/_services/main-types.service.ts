import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import axiosWrapper from "./axiosWrapper";
import { MainType } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

interface Payload {
  name: string;
  requiresEvidence?: boolean;
}

const api = axiosWrapper({
  baseURL: "/main-types",
});

const create = async (payload: Payload) => {
  const { data } = await api.post<MainType>("", payload);
  return data;
};

const findAll = async (filters: { name?: string }, signal?: AbortSignal) => {
  const { data } = await api.get<MainType[]>("", {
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
  const { data } = await api.get<MainType>(`/${id}`);
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<MainType>(`/${id}`, payload);
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<MainType>(`/${id}`);
  return data;
};

// Igual que findAll, pero paginado en la BD (page 1-based).
// Los filtros vacíos no se envían.
const findAllPaginated = async ({
  page,
  limit,
  orderBy,
  order,
  ...filters
}: {
  page: number;
  limit: number;
  [key: string]: string | number | undefined;
} & SortQuery) => {
  const { data } = await api.get<{ data: MainType[]; count: number }>("", {
    params: {
      includeInactive: true,
      page,
      limit,
      ...sortQueryParams({ orderBy, order }),
      ...Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value !== "" && value !== undefined),
      ),
    },
  });
  return data;
};

export const MainTypesService = {
  findAllPaginated,
  create: withCatalogInvalidation(create, "mainTypes"),
  findAll,
  findOne,
  update: withCatalogInvalidation(update, "mainTypes"),
  remove: withCatalogInvalidation(remove, "mainTypes"),
};

import { IFiltersEmployees } from "@routes/employees/_components/FiltersEmployees";
import { CatalogEmployee, Employee, EmployeeOption } from "@interfaces";
import axiosWrapper from "./axiosWrapper";
import { withCatalogInvalidation } from "@shared/libs/catalogKeys";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

const api = axiosWrapper({
  baseURL: "/employees",
});

interface Payload {
  code: string;
  name: string;
}

/**
 * Colaboradores para selectores (EPP, ICS, CIAEL): solo id, código y nombre
 * (`view=options`). Con área, puesto, género y plantas eran ~800 KB.
 */
const findAll = async (
  { manufacturingPlantId, positionId, areaId, name, isActive }: IFiltersEmployees,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<EmployeeOption[]>("", {
    params: {
      view: "options",
      ...(manufacturingPlantId && { manufacturingPlantId }),
      ...(name && { name }),
      ...(positionId && { positionId }),
      ...(areaId && { areaId }),
      ...(isActive !== undefined && isActive !== "" && { isActive }),
    },
    signal,
  });
  return data;
};

const findAllPaginated = async (
  {
    page,
    limit,
    orderBy,
    order,
    ...filters
  }: Omit<IFiltersEmployees, "areaId" | "positionId"> & {
    areaId?: string;
    positionId?: string;
    genreId?: string;
    page: number;
    limit: number;
  } & SortQuery,
  signal?: AbortSignal,
) => {
  const { manufacturingPlantId, name, areaId, positionId, genreId, isActive } = filters;
  const { data } = await api.get<{ data: Employee[]; count: number }>("", {
    params: {
      includeInactive: true,
      page,
      limit,
      ...sortQueryParams({ orderBy, order }),
      ...(manufacturingPlantId && { manufacturingPlantId }),
      ...(name && { name }),
      ...(areaId && { areaId }),
      ...(positionId && { positionId }),
      ...(genreId && { genreId }),
      ...(isActive && { isActive }),
    },
    signal,
  });
  return data;
};

const create = async (payload: Payload) => {
  const { data } = await api.post<Employee>("", payload);
  return data;
};

const update = async (id: number, payload: Payload) => {
  const { data } = await api.patch<Employee>(`/${id}`, payload);
  return data;
};

const findOne = async (id: number, signal?: AbortSignal) => {
  const { data } = await api.get<Employee>(`/${id}`, { signal });
  return data;
};

const catalogs = async (signal?: AbortSignal) => {
  const { data } = await api.get<CatalogEmployee>(`/catalogs`, { signal });
  return data;
};

const remove = async (id: number) => {
  const { data } = await api.delete<Employee>(`/${id}`);
  return data;
};

export const EmployeesService = {
  findAll,
  findAllPaginated,
  create: withCatalogInvalidation(create, "employees"),
  update: withCatalogInvalidation(update, "employees"),
  findOne,
  catalogs,
  remove: withCatalogInvalidation(remove, "employees"),
};

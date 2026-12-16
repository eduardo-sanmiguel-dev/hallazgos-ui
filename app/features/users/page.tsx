import { useState } from "react";

import { useRouter } from "@shared/navigation";

import { Button } from "@mui/material";
import Add from "@mui/icons-material/Add";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { UsersService } from "@services";
import TableUsers, { USER_DEFAULT_SORT, USER_SORT_OPTIONS } from "./_components/TableUsers";
import FiltersUsers, { DEFAULT_FILTERS_USERS, IFiltersUsers } from "./_components/FiltersUsers";
import listBones from "./users-list.bones.json";

const UsersPage = () => {
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersUsers>(() => ({
    ...DEFAULT_FILTERS_USERS,
    manufacturingPlantId: restoredPlant,
  }));

  const router = useRouter();

  const sort = useTableSort("users", USER_SORT_OPTIONS, USER_DEFAULT_SORT);

  const {
    rows: data,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "users",
    filters,
    sort: sort.sort,
    fetcher: (filters, { page, limit, ...sorting }, signal) =>
      UsersService.findAllPaginated(
        {
          ...filters,
          page,
          limit,
          ...sorting,
        },
        signal,
      ),
  });

  return (
    <>
      <PageHeader title="Usuarios">
        <Button
          data-dd-action-name="Crear usuario"
          variant="contained"
          startIcon={<Add />}
          onClick={() => router.push("/users/form")}
        >
          Crear usuario
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersUsers sort={sort} filters={filters} setFilters={setFilters} count={count} />
      <BoneSkeleton name="users-list" bones={listBones} loading={isLoading}>
        <TableUsers sorting={sort} rows={data} getData={getData} pagination={pagination} />
      </BoneSkeleton>
    </>
  );
};

export default UsersPage;

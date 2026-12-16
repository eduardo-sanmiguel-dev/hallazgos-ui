import { useState } from "react";

import { useRouter } from "@shared/navigation";

import { Button } from "@mui/material";
import Add from "@mui/icons-material/Add";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { AreasService } from "@services";
import TableAreas, { AREA_DEFAULT_SORT, AREA_SORT_OPTIONS } from "./_components/TableAreas";
import FiltersAreas, {
  DEFAULT_FILTERS_AREAS,
  type IFiltersAreas,
} from "./_components/FiltersAreas";
import listBones from "./areas-list.bones.json";

const AreasPage = () => {
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersAreas>(() => ({
    ...DEFAULT_FILTERS_AREAS,
    manufacturingPlantId: restoredPlant,
  }));

  const router = useRouter();

  const sort = useTableSort("areas", AREA_SORT_OPTIONS, AREA_DEFAULT_SORT);

  const {
    rows: data,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "areas",
    allowAllRows: true,
    filters,
    sort: sort.sort,
    fetcher: (filters, { page, limit, ...sorting }, signal) =>
      AreasService.findAllPaginated(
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
      <PageHeader title="Zonas">
        <Button
          data-dd-action-name="Crear lugar"
          variant="contained"
          startIcon={<Add />}
          onClick={() => router.push("/areas/form")}
        >
          Crear lugar
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersAreas sort={sort} filters={filters} setFilters={setFilters} count={count} />
      <BoneSkeleton name="areas-list" bones={listBones} loading={isLoading}>
        <TableAreas sorting={sort} rows={data} getData={getData} pagination={pagination} />
      </BoneSkeleton>
    </>
  );
};

export default AreasPage;

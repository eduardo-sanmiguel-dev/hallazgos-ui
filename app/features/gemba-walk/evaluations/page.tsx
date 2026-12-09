import { useState } from "react";

import { useRouter } from "@shared/navigation";

import { Button } from "@mui/material";
import Add from "@mui/icons-material/Add";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { GembaWalkEvaluationsService } from "@services";
import TableGembaWalkEvaluations, {
  GEMBA_WALK_EVALUATION_DEFAULT_SORT,
  GEMBA_WALK_EVALUATION_SORT_OPTIONS,
} from "./_components/TableGembaWalkEvaluations";
import FiltersGembaWalkEvaluations, {
  IFiltersGembaWalkEvaluations,
} from "./_components/FiltersGembaWalkEvaluations";
import listBones from "./gemba-walk-evaluations-list.bones.json";

// Valores iniciales de los filtros (también para "Limpiar filtros").
const defaultFilters = (): IFiltersGembaWalkEvaluations => ({
  manufacturingPlantId: "",
  category: "",
  search: "",
});

const GembaWalkEvaluationsPage = () => {
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersGembaWalkEvaluations>(() => ({
    ...defaultFilters(),
    manufacturingPlantId: restoredPlant,
  }));

  const router = useRouter();

  const sort = useTableSort(
    "gemba-walk/evaluations",
    GEMBA_WALK_EVALUATION_SORT_OPTIONS,
    GEMBA_WALK_EVALUATION_DEFAULT_SORT,
  );

  const {
    rows: data,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "gemba-walk/evaluations",
    allowAllRows: true,
    filters,
    sort: sort.sort,
    fetcher: (filters, { page, limit, ...sorting }) =>
      GembaWalkEvaluationsService.findAllPaginated({
        ...filters,
        page,
        limit,
        ...sorting,
      }),
  });

  return (
    <>
      <PageHeader title="Gemba Walk - Evaluaciones">
        <Button
          data-dd-action-name="Crear concepto de Gemba Walk"
          variant="contained"
          startIcon={<Add />}
          onClick={() => router.push("/gemba-walk/evaluations/form")}
        >
          Crear concepto
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersGembaWalkEvaluations
        sort={sort}
        filters={filters}
        setFilters={setFilters}
        count={count}
        canClear={JSON.stringify(filters) !== JSON.stringify(defaultFilters())}
        onClear={() => setFilters(defaultFilters())}
      />
      <BoneSkeleton name="gemba-walk-evaluations-list" bones={listBones} loading={isLoading}>
        <TableGembaWalkEvaluations
          sorting={sort}
          rows={data}
          getData={getData}
          pagination={pagination}
        />
      </BoneSkeleton>
    </>
  );
};

export default GembaWalkEvaluationsPage;

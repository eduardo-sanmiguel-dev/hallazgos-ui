import { useState } from "react";

import { useRouter } from "@shared/navigation";

import Button from "@mui/material/Button";
import Add from "@mui/icons-material/Add";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { ExtinguisherInspectionsService } from "@services";
import ExtinguisherInspectionsTable, {
  EXTINGUISHER_INSPECTION_DEFAULT_SORT,
  EXTINGUISHER_INSPECTION_SORT_OPTIONS,
} from "./_components/ExtinguisherInspectionsTable";
import FiltersExtinguisherInspections, {
  DEFAULT_FILTERS_EXTINGUISHER_INSPECTIONS,
  IFiltersExtinguisherInspections,
} from "./_components/FiltersExtinguisherInspections";
import listBones from "./extinguisher-inspection-list.bones.json";

const ExtinguisherInspectionPage = () => {
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersExtinguisherInspections>(() => ({
    ...DEFAULT_FILTERS_EXTINGUISHER_INSPECTIONS,
    manufacturingPlantId: restoredPlant,
  }));

  const router = useRouter();

  const sort = useTableSort(
    "extinguisher-inspection",
    EXTINGUISHER_INSPECTION_SORT_OPTIONS,
    EXTINGUISHER_INSPECTION_DEFAULT_SORT,
  );

  const {
    rows: data,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "extinguisher-inspection",
    filters,
    sort: sort.sort,
    fetcher: (filters, params, signal) =>
      ExtinguisherInspectionsService.findAllPaginated({ ...filters, ...params }, signal),
  });

  return (
    <>
      <PageHeader title="Inspecciones de extintores">
        <Button
          data-dd-action-name="Crear inspección"
          variant="contained"
          startIcon={<Add />}
          onClick={() => router.push("/extinguisher-inspection/form")}
        >
          Crear inspección
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersExtinguisherInspections
        filters={filters}
        setFilters={setFilters}
        count={count}
        sort={sort}
      />
      <BoneSkeleton name="extinguisher-inspection-list" bones={listBones} loading={isLoading}>
        <ExtinguisherInspectionsTable sorting={sort} rows={data} pagination={pagination} />
      </BoneSkeleton>
    </>
  );
};

export default ExtinguisherInspectionPage;

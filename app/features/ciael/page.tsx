import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import AddIcon from "@mui/icons-material/Add";
import { Button } from "@mui/material";

import DialogCreateCiael from "./components/DialogCreateCiael";
import TableCiaels, { CIAEL_DEFAULT_SORT, CIAEL_SORT_OPTIONS } from "./components/TableCiaels";
import FiltersCiaels, {
  DEFAULT_FILTERS_CIAELS,
  type IFiltersCiaels,
} from "./components/FiltersCiaels";
import { CiaelsService } from "@services";
import SimCardDownloadIcon from "@mui/icons-material/SimCardDownload";
import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import listBones from "./ciael-list.bones.json";

const CiaelPage = () => {
  const [open, setOpen] = useState(false);
  // Con la planta que restaura su filtro: la primera página sale una vez.
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<IFiltersCiaels>(() => ({
    ...DEFAULT_FILTERS_CIAELS,
    manufacturingPlantId: restoredPlant,
  }));
  const downloadExcel = useMutation({
    mutationFn: () => CiaelsService.downloadExcel(),
  });

  const sort = useTableSort("ciael", CIAEL_SORT_OPTIONS, CIAEL_DEFAULT_SORT);

  const {
    rows: ciaels,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "ciael",
    filters,
    sort: sort.sort,
    fetcher: (filters, params, signal) =>
      CiaelsService.findAllPaginated({ ...filters, ...params }, signal),
  });

  return (
    <>
      <DialogCreateCiael open={open} setOpen={setOpen} getData={getData} />
      <PageHeader title="CIAEL">
        <Button
          data-dd-action-name="Crear reporte CIAEL"
          variant="contained"
          onClick={() => setOpen(true)}
          startIcon={<AddIcon />}
        >
          Crear reporte
        </Button>
        <Button
          variant="outlined"
          startIcon={<SimCardDownloadIcon />}
          onClick={() => downloadExcel.mutate()}
          loading={downloadExcel.isPending}
        >
          Excel
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FiltersCiaels filters={filters} setFilters={setFilters} count={count} sort={sort} />
      <BoneSkeleton name="ciael-list" bones={listBones} loading={isLoading}>
        <TableCiaels sorting={sort} data={ciaels} pagination={pagination} />
      </BoneSkeleton>
    </>
  );
};

export default CiaelPage;

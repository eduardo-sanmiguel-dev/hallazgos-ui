import { STATUS_OPEN, STATUS_IN_PROGRESS, STATUS_CLOSED } from "@shared/constants";
import { STATUS_CANCELLED } from "@shared/constants/semanticTones";
import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter, useSearchParams } from "@shared/navigation";

import { Grid } from "@mui/material";
import { Button } from "@mui/material";
import AddAPhotoIcon from "@mui/icons-material/AddAPhoto";
import SimCardDownloadIcon from "@mui/icons-material/SimCardDownload";
import { toast } from "sonner";

import TableEvidences, {
  EVIDENCE_DEFAULT_SORT,
  EVIDENCE_SORT_OPTIONS,
} from "./_components/TableEvidences";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import ErrorState from "@shared/components/ErrorState";
import FiltersEvidence, { FiltersEvidences } from "./_components/FiltersEvidence";
import DownloadExcelDialog from "./_components/DownloadExcelDialog";
import { useEvidences, useRestoredPlantId, useTableSort } from "@hooks";
import { sortSummary } from "@shared/utils/tableSort";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import { EvidencesService } from "@services";
import listBones from "./hallazgos-list.bones.json";

const filtersFromSearch = (
  searchParams: URLSearchParams,
): { filters: Partial<FiltersEvidences>; linkedId?: number } | null => {
  const parseIds = (value: string | null) =>
    (value || "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => /^\d+$/.test(item));

  // Enlace a un hallazgo: la lista solo con él y su detalle abierto.
  const evidenceId = searchParams.get("evidenceId") || "";
  if (/^\d+$/.test(evidenceId)) {
    return {
      filters: {
        evidenceId,
        manufacturingPlantId: "",
        mainTypeIds: [],
        secondaryTypeIds: [],
        areaIds: [],
        zoneIds: [],
        responsibleIds: [],
        states: [],
        startDate: "",
        endDate: "",
      },
      linkedId: Number(evidenceId),
    };
  }

  const manufacturingPlantId = searchParams.get("manufacturingPlantId") || "";
  const mainTypeIds = parseIds(searchParams.get("mainTypeIds"));
  const areaIds = parseIds(searchParams.get("areaIds"));
  const responsibleIds = parseIds(searchParams.get("responsibleIds"));
  const states = (searchParams.get("states") || "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) =>
      [STATUS_OPEN, STATUS_IN_PROGRESS, STATUS_CLOSED, STATUS_CANCELLED].includes(value),
    );
  const startDate = searchParams.get("startDate") || "";
  const endDate = searchParams.get("endDate") || "";

  const hasAnyDashboardFilter =
    !!manufacturingPlantId ||
    !!startDate ||
    !!endDate ||
    mainTypeIds.length > 0 ||
    areaIds.length > 0 ||
    responsibleIds.length > 0 ||
    states.length > 0;

  if (!hasAnyDashboardFilter) {
    return null;
  }

  return {
    filters: {
      manufacturingPlantId,
      mainTypeIds,
      areaIds,
      responsibleIds,
      startDate,
      endDate,
      secondaryTypeIds: [],
      zoneIds: [],
      states,
      evidenceId: "",
    },
  };
};

export default function HallazgosPage() {
  const searchParams = useSearchParams();

  // Filtros de la URL (enlace del dashboard o de un correo) o, sin ellos, la
  // planta que el filtro restaura, desde el primer render: si llegaban
  // después, la lista pedía primero la página sin filtros y luego la
  // filtrada (dos peticiones al abrir).
  const restoredPlant = useRestoredPlantId();
  const [initial] = useState(() => filtersFromSearch(searchParams));
  const [filters, setFilters] = useState<FiltersEvidences>(() => ({
    evidenceId: "",
    manufacturingPlantId: restoredPlant,
    mainTypeIds: [],
    secondaryTypeIds: [],
    areaIds: [],
    zoneIds: [],
    responsibleIds: [],
    states: [],
    startDate: "",
    endDate: "",
    ...initial?.filters,
  }));

  // Hallazgo a abrir al cargar (?evidenceId=, el botón "Ver hallazgo" de
  // los correos). En la página: sobrevive a que la tabla se vuelva a montar
  // mientras carga; se olvida al cerrar su detalle.
  const [linkedEvidenceId, setLinkedEvidenceId] = useState(initial?.linkedId ?? 0);

  // El orden lo resuelve la API; también se aplica a las descargas.
  const sort = useTableSort("evidences", EVIDENCE_SORT_OPTIONS, EVIDENCE_DEFAULT_SORT);

  const {
    refresh: getData,
    evidences,
    isLoading,
    isError,
    countEvidence,
    page,
    setPage,
    rowsPerPage,
    setRowsPerPage,
  } = useEvidences(filters, sort.sort);

  const router = useRouter();

  // El Excel pide planta y período en un diálogo (se monta al abrirlo, con
  // los filtros vigentes de la lista).
  const [excelDialogOpen, setExcelDialogOpen] = useState(false);
  const downloadPdf = useMutation({
    mutationFn: (pdfFilters: FiltersEvidences) =>
      EvidencesService.downloadPdf(pdfFilters, sort.sort),
  });

  const createPdf = () => {
    if (!filters.manufacturingPlantId) {
      toast.error("Seleccione una planta");
      return;
    }

    if (countEvidence > 500) {
      toast.error("El número máximo de registros para exportar en PDF es 500");
      return;
    }

    downloadPdf.mutate(filters);
  };

  // Una URL nueva mientras la página sigue abierta (otro enlace) aplica sus
  // filtros; la de entrada ya se aplicó arriba.
  const query = searchParams.toString();
  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    const restored = filtersFromSearch(searchParams);
    if (restored) {
      setFilters((prev) => ({ ...prev, ...restored.filters }));
      if (restored.linkedId !== undefined) setLinkedEvidenceId(restored.linkedId);
    }
  }

  return (
    <>
      <PageHeader title="Hallazgos">
        <Button
          data-dd-action-name="Crear hallazgo"
          variant="contained"
          startIcon={<AddAPhotoIcon />}
          onClick={() => router.push("/hallazgos/form")}
        >
          Crear hallazgo
        </Button>
        <RefreshButton onClick={() => getData()} />
        <Button
          variant="outlined"
          startIcon={<SimCardDownloadIcon />}
          onClick={() => setExcelDialogOpen(true)}
        >
          Excel
        </Button>
        <Button
          variant="outlined"
          startIcon={<SimCardDownloadIcon />}
          onClick={() => createPdf()}
          loading={downloadPdf.isPending}
        >
          PDF
        </Button>
      </PageHeader>
      {excelDialogOpen && (
        <DownloadExcelDialog
          filters={filters}
          sort={sort.sort}
          sortLabel={sortSummary(sort.sort, sort.options)}
          onClose={() => setExcelDialogOpen(false)}
        />
      )}
      <Grid container>
        <Grid
          size={{
            xs: 12,
            sm: 12,
            md: 12,
          }}
        >
          <FiltersEvidence
            filters={filters}
            setFilters={setFilters}
            count={countEvidence}
            sort={sort}
          />
        </Grid>
        <Grid
          size={{
            xs: 12,
            sm: 12,
            md: 12,
          }}
        >
          {isError ? (
            <ErrorState
              offline={typeof navigator !== "undefined" && !navigator.onLine}
              onRetry={getData}
            />
          ) : (
            <BoneSkeleton name="hallazgos-list" bones={listBones} loading={isLoading}>
              <TableEvidences
                rows={evidences}
                getData={getData}
                page={page}
                setPage={setPage}
                rowsPerPage={rowsPerPage}
                setRowsPerPage={setRowsPerPage}
                countEvidence={countEvidence}
                openEvidenceId={linkedEvidenceId}
                onCloseLinkedEvidence={() => setLinkedEvidenceId(0)}
                sorting={sort}
              />
            </BoneSkeleton>
          )}
        </Grid>
      </Grid>
    </>
  );
}

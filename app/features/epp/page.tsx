import { useEffect, useState } from "react";

import { Button, Grid, Paper } from "@mui/material";
import PersonSearchIcon from "@mui/icons-material/PersonSearch";

import RegisterEppDelivery from "./_components/RegisterEppDelivery";
import TableEpps, { EPP_DEFAULT_SORT, EPP_SORT_OPTIONS } from "./_components/TableEpps";
import FiltersEpp, { DEFAULT_FILTERS_EPP, type IFiltersEpp } from "./_components/FiltersEpp";
import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import { useUserSessionStore } from "@store";
import { EppService } from "@services";
import { EppSortableColumn } from "@interfaces";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import EmptyState from "@shared/components/EmptyState";

export default function EppPage() {
  const manufacturingPlants = useUserSessionStore((state) => state.manufacturingPlants);
  const restoredPlant = useRestoredPlantId();
  const [manufacturingPlantId, setManufacturingPlantId] = useState<string>(restoredPlant);
  const sort = useTableSort("epp", EPP_SORT_OPTIONS, EPP_DEFAULT_SORT);
  const [filters, setFilters] = useState<IFiltersEpp>(DEFAULT_FILTERS_EPP);
  // La lista no se carga al entrar: en producción ~2 de 3 visitas solo
  // registran entregas y casi la mitad de las cargas eran la recarga tras
  // registrar (OpenObserve, nov-dic 2026). Aparece al buscar o filtrar, o con
  // "Ver todas las entregas".
  const [showAll, setShowAll] = useState(false);
  const hasFilters = Object.values(filters).some(Boolean);
  const listVisible = showAll || hasFilters;
  // Sin planta se ve la tabla con "Elige una planta" (y su conteo y orden).
  const tableShown = !manufacturingPlantId || listVisible;

  // Planta, filtros y orden forman la consulta: cualquier cambio vuelve a la
  // página 1 y las respuestas viejas se descartan (usePaginatedList).
  const {
    rows,
    count,
    pagination: { page, setPage, rowsPerPage, setRowsPerPage, isFetching, isError, onRetry },
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "epp",
    filters: { manufacturingPlantId, ...filters },
    sort: sort.sort,
    fetcher: (query, { page, limit, orderBy, order }, signal) =>
      EppService.findPaginated(
        {
          ...query,
          page,
          limit,
          orderBy: orderBy as EppSortableColumn | undefined,
          order,
        },
        signal,
      ),
    debounceMs: 400,
    // La planta seleccionada debe estar también en los filtros del debounce.
    enabled: (query) =>
      listVisible &&
      !!query.manufacturingPlantId &&
      query.manufacturingPlantId === manufacturingPlantId,
  });

  // Si la página quedó vacía (p. ej. se borró el último registro), ir a la
  // última con datos.
  useEffect(() => {
    if (!rows.length && count > 0 && page > 0) {
      setPage(Math.max(0, Math.ceil(count / rowsPerPage) - 1));
    }
  }, [rows, count, page, rowsPerPage, setPage]);

  return (
    <>
      <PageHeader title="EPP - Equipos de protección personal">
        {/* El diálogo y su estado viven en RegisterEppDelivery: abrirlo ya
            no vuelve a pintar la tabla. */}
        {/* Tras registrar, la lista solo se recarga si está a la vista. */}
        <RegisterEppDelivery onCreated={() => listVisible && getData()} />
        {listVisible && <RefreshButton onClick={() => getData()} />}
      </PageHeader>
      <FiltersEpp
        manufacturingPlantId={manufacturingPlantId}
        onManufacturingPlantChange={(nextPlantId) => {
          if (nextPlantId === manufacturingPlantId) return;
          setManufacturingPlantId(nextPlantId);
          // Los equipos son por planta.
          setFilters((prev) => ({ ...prev, equipmentId: "" }));
        }}
        manufacturingPlants={manufacturingPlants}
        filters={filters}
        setFilters={setFilters}
        count={tableShown ? count : undefined}
        sort={tableShown ? sort : undefined}
      />
      <Grid container spacing={2}>
        <Grid
          size={{
            xs: 12,
            sm: 12,
            md: 12,
          }}
        >
          {!tableShown ? (
            <Paper>
              <EmptyState
                icon={<PersonSearchIcon />}
                title="Consulta de entregas"
                description="Busca un colaborador por nombre o cédula, usa un filtro o muestra la lista completa."
              >
                <Button
                  variant="outlined"
                  onClick={() => setShowAll(true)}
                  data-dd-action-name="Ver todas las entregas de EPP"
                >
                  Ver todas las entregas
                </Button>
              </EmptyState>
            </Paper>
          ) : (
            <TableEpps
              rows={rows}
              manufacturingPlantId={manufacturingPlantId}
              count={count}
              isLoading={isLoading || isFetching}
              page={page}
              rowsPerPage={rowsPerPage}
              hasFilters={hasFilters}
              sorting={sort}
              onPageChange={setPage}
              onRowsPerPageChange={setRowsPerPage}
              onHistoryDeleted={getData}
              isError={isError}
              onRetry={onRetry}
            />
          )}
        </Grid>
      </Grid>
    </>
  );
}

import { type Dispatch, type SetStateAction, useState } from "react";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { FiltersEvidences } from "@routes/hallazgos/_components/FiltersEvidence";
import { EvidencesService } from "@services/evidences.service";
import type { EvidenceRow } from "@interfaces";
import type { SortState } from "@shared/utils/tableSort";
import { useRowsPerPage } from "./useRowsPerPage";
import { useDebouncedFilters } from "./useDebouncedFilters";

const EMPTY_ROWS: EvidenceRow[] = [];

/**
 * Lista de hallazgos (GET /evidences) con los filtros, la página y las filas
 * por página. Se vuelve a pedir sola al cambiar cualquiera de ellos; una
 * respuesta vieja que llegue tarde no pisa a la vigente. Cambiar filtros u
 * orden vuelve a la página 1 en el mismo render.
 */
export const useEvidences = (filters: FiltersEvidences, sort?: SortState) => {
  const sortKey = sort ? `${sort.orderBy}:${sort.order}` : "";
  // Sin "Todos": son miles de hallazgos.
  const { rowsPerPage, setRowsPerPage, ready: rowsPerPageReady } = useRowsPerPage("evidences");
  // Se consulta tras una pausa: varias opciones elegidas seguidas (zonas,
  // clasificaciones, estatus) o una fecha tecleada son una sola petición.
  const { debounced: queryFilters, isPending: filtersPending } = useDebouncedFilters(filters);
  // La página se guarda con los filtros y orden vigentes: al cambiar cualquiera
  // de los dos vuelve a 0 sin pedir primero una página inexistente.
  const pageKey = `${JSON.stringify(queryFilters)}|${sortKey}`;
  const [pageState, setPageState] = useState({ page: 0, pageKey });
  const page = pageState.pageKey === pageKey ? pageState.page : 0;
  const setPage: Dispatch<SetStateAction<number>> = (action) =>
    setPageState((previous) => {
      const current = previous.pageKey === pageKey ? previous.page : 0;
      return { page: typeof action === "function" ? action(current) : action, pageKey };
    });

  const query = useQuery({
    queryKey: ["list", "evidences", queryFilters, sortKey, page, rowsPerPage],
    queryFn: ({ signal }) =>
      EvidencesService.findPaginated(
        queryFilters,
        {
          page: page + 1,
          limit: rowsPerPage,
          ...(sort && { orderBy: sort.orderBy, order: sort.order }),
        },
        signal,
      ),
    placeholderData: keepPreviousData,
    // Hasta leer las filas por página guardadas: evita pedir dos veces.
    enabled: rowsPerPageReady,
    // Siempre lo último al volver a la pantalla, sin recargar (ni mostrar el
    // esqueleto) al regresar a la pestaña.
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const isInitialLoading = query.isPending && !query.data;

  return {
    /** Vuelve a pedir la página actual (botón Recargar, tras una acción). */
    refresh: () => void query.refetch(),
    /** Primera carga (sin datos aún): solo aquí se muestra el esqueleto. */
    isInitialLoading,
    /** Cualquier carga o recarga en curso (sin desmontar la tabla). */
    isFetching: query.isFetching,
    /** Compatibilidad: equivale a la primera carga. */
    isLoading: isInitialLoading,
    /** Un filtro cambió y la consulta espera la pausa (aún sin pedirse). */
    filtersPending,
    // La consulta falló: la página muestra ErrorState con "Reintentar".
    isError: query.isError && !query.isFetching,
    evidences: query.data?.data ?? EMPTY_ROWS,
    countEvidence: query.data?.count ?? 0,
    page,
    setPage,
    rowsPerPage,
    setRowsPerPage,
  };
};

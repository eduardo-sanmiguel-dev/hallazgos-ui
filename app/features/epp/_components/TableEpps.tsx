import { useEffect, useRef, useState } from "react";

import { useMutation, useQuery } from "@tanstack/react-query";

import Image from "@shared/components/AppImage";

import { Alert } from "@mui/material";
import { Box } from "@mui/material";
import { Button } from "@mui/material";
import { CircularProgress } from "@mui/material";
import { Collapse } from "@mui/material";
import { IconButton } from "@mui/material";
import { LinearProgress } from "@mui/material";
import { Table } from "@mui/material";
import { TableBody } from "@mui/material";
import { TableContainer } from "@mui/material";
import { TableHead } from "@mui/material";
import { TablePagination } from "@mui/material";
import { Typography } from "@mui/material";
import { Paper } from "@mui/material";
import { Stack } from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import SimCardDownloadIcon from "@mui/icons-material/SimCardDownload";
import DeleteIcon from "@mui/icons-material/Delete";

import { stringYYYYMMDDToDDMMYYYY } from "@shared/utils";
import type { SortOption, SortState } from "@shared/utils";
import type { TableSortControl } from "@hooks/useTableSort";
import { SortHeaderCell } from "@shared/components/SortableHeader";
import { StyledTableCell, StyledTableRow } from "@shared/components/TableDefault";
import { useUserSessionStore } from "@store";
import { useConfirmDialog } from "@shared/components/ConfirmDialog";
import { EppService } from "@services";
import { Epp, EppHistoryItem } from "@interfaces";
import { useMediaQuery } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import ErrorState from "@shared/components/ErrorState";
import EmptyState from "@shared/components/EmptyState";
import { TableBodyState } from "@shared/components/TableDefaultServer";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import { constants } from "@constants";
import { useStaggerNewItems } from "@hooks/useStaggerNewItems";
import listBones from "../epp-list.bones.json";
import historyBones from "../epp-history.bones.json";

const HISTORY_COLUMNS = 7;

// Esqueletos a la medida de la lista y del historial de un colaborador
// (BoneSkeleton, `pnpm bones`).
const BONES_NAME = "epp-list";
const HISTORY_BONES_NAME = "epp-history";
const HISTORY_LABEL = "Cargando historial…";

interface HistoryProps {
  epp: Epp;
  manufacturingPlantId: string;
  currentUserId: number;
  onHistoryEmptied: () => void;
}

// Historial de entregas de un colaborador: se pide al abrirlo y al recargar
// la lista con él abierto. Lo usan la fila de la tabla y la tarjeta de celular.
function useEmployeeHistory({
  epp,
  manufacturingPlantId,
  onHistoryEmptied,
  open,
}: Omit<HistoryProps, "currentUserId"> & { open: boolean }) {
  const { confirm, confirmDialog } = useConfirmDialog();

  // Se pide al expandir la fila (antes no); mientras se recarga se muestra
  // lo último cargado.
  const query = useQuery({
    queryKey: ["epp", "employee-history", epp.id, manufacturingPlantId],
    queryFn: () => EppService.findEmployeeHistory(epp.id, manufacturingPlantId),
    enabled: open,
    staleTime: 0,
  });
  const { refetch } = query;

  // Y otra vez cada vez que la tabla se recarga con la fila abierta (`epp`
  // es otro objeto); la primera vez ya lo pide `enabled`.
  const shownEpp = useRef(epp);
  useEffect(() => {
    if (shownEpp.current === epp) return;
    shownEpp.current = epp;
    if (open) void refetch();
  }, [open, epp, refetch]);

  // Devuelve el historial cargado, o null si falló.
  const loadHistory = async () => {
    const result = await refetch();
    return result.isSuccess ? result.data : null;
  };

  const removeHistoryMutation = useMutation({
    mutationFn: (equipmentHistoryId: number) => EppService.removeHistory(equipmentHistoryId),
  });

  const confirmRemoveHistory = async (equipmentHistoryId: number) => {
    await confirm({
      title: "Confirmar eliminación",
      description: "¿Desea eliminar este registro del historial?",
      confirmLabel: "Eliminar",
      tone: "danger",
      action: async () => {
        await removeHistoryMutation.mutateAsync(equipmentHistoryId);
        // Sin entregas el colaborador sale de la lista: se recarga la tabla.
        const items = await loadHistory();
        if (!items?.length) onHistoryEmptied();
      },
    });
  };

  // null = todavía no se ha cargado (se pide al expandir la fila).
  const history: EppHistoryItem[] | null = query.data ?? null;
  const status: "idle" | "loading" | "error" = query.isError
    ? "error"
    : query.isFetching
      ? "loading"
      : "idle";
  const isFirstLoad = history === null && status !== "error";

  return {
    history,
    status,
    loadHistory,
    confirmRemoveHistory,
    confirmDialog,
    isFirstLoad,
  };
}

// Archivo de entregas del colaborador (Excel). Deshabilita el botón mientras
// se descarga: antes un doble clic lo pedía dos veces.
/** Texto alternativo de una firma: quién firmó, qué recibió y cuándo. */
const signatureAlt = (epp: Epp, item: EppHistoryItem) =>
  `Firma de ${epp.name} al recibir ${item.equipment.name} el ${stringYYYYMMDDToDDMMYYYY(item.deliveryDate)}`;

const useDownloadEppFile = (epp: Epp) =>
  useMutation({
    mutationFn: () => EppService.downloadFile(epp.id, epp.code),
  });

function Row({ epp, manufacturingPlantId, currentUserId, onHistoryEmptied }: HistoryProps) {
  const [open, setOpen] = useState(false);
  const download = useDownloadEppFile(epp);
  const { history, status, loadHistory, confirmRemoveHistory, confirmDialog, isFirstLoad } =
    useEmployeeHistory({
      epp,
      manufacturingPlantId,
      onHistoryEmptied,
      open,
    });

  return (
    <>
      <StyledTableRow sx={{ "& > *": { borderBottom: "unset" } }}>
        <StyledTableCell>
          <IconButton
            aria-label={open ? `Ocultar historial de ${epp.name}` : `Ver historial de ${epp.name}`}
            data-dd-action-name={
              open ? "Ocultar historial de entregas" : "Ver historial de entregas"
            }
            aria-expanded={open}
            size="small"
            onClick={() => setOpen(!open)}
          >
            {open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
          </IconButton>
        </StyledTableCell>
        <StyledTableCell component="th" scope="row">
          {epp.name}
        </StyledTableCell>
        <StyledTableCell>{epp.code}</StyledTableCell>
        <StyledTableCell>{epp.position.name}</StyledTableCell>
        <StyledTableCell>{epp.area.name}</StyledTableCell>
        <StyledTableCell align="center">
          <IconButton
            color="primary"
            aria-label={`Descargar archivo de ${epp.name}`}
            data-dd-action-name="Descargar comprobante de entregas"
            onClick={() => download.mutate()}
            disabled={download.isPending}
          >
            <SimCardDownloadIcon fontSize="large" />
          </IconButton>
        </StyledTableCell>
      </StyledTableRow>
      <StyledTableRow>
        <StyledTableCell style={{ paddingBottom: 0, paddingTop: 0 }} colSpan={6}>
          <Collapse in={open} timeout="auto" unmountOnExit>
            <Box sx={{ margin: 1 }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 1 }}>
                <Typography variant="h6" component="div">
                  Historial de entrega
                </Typography>
                {/* Anunciado por lectores de pantalla (role="status"). */}
                <Box component="output" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  {isFirstLoad && (
                    <>
                      <CircularProgress size={16} aria-hidden />
                      <Typography variant="body2" color="text.secondary">
                        Cargando historial…
                      </Typography>
                    </>
                  )}
                </Box>
              </Stack>

              {status === "error" && (
                <Alert
                  severity="error"
                  sx={{ mb: 1 }}
                  action={
                    <Button color="inherit" size="small" onClick={() => void loadHistory()}>
                      Reintentar
                    </Button>
                  }
                >
                  {history
                    ? "No se pudo actualizar el historial; se muestra el último cargado."
                    : "No se pudo cargar el historial."}
                </Alert>
              )}

              {/* Al actualizar se conserva lo cargado y se indica arriba. */}
              <Box sx={{ height: 4 }}>
                {status === "loading" && history && (
                  <LinearProgress aria-label="Actualizando historial" />
                )}
              </Box>

              {isFirstLoad && (
                <BoneSkeleton
                  name={HISTORY_BONES_NAME}
                  bones={historyBones}
                  loading
                  label={HISTORY_LABEL}
                />
              )}
              {history && (
                <BoneSkeleton name={HISTORY_BONES_NAME} bones={historyBones} loading={false}>
                  <Table
                    size="small"
                    aria-label={`Historial de entrega de ${epp.name}`}
                    aria-busy={status === "loading"}
                  >
                    <TableHead>
                      <StyledTableRow>
                        <StyledTableCell>Epp</StyledTableCell>
                        <StyledTableCell>Fecha de entrega</StyledTableCell>
                        <StyledTableCell>Fecha devolución</StyledTableCell>
                        <StyledTableCell>Observaciones</StyledTableCell>
                        <StyledTableCell>Firma</StyledTableCell>
                        <StyledTableCell>Entregado por</StyledTableCell>
                        <StyledTableCell align="center">Acciones</StyledTableCell>
                      </StyledTableRow>
                    </TableHead>
                    <TableBody>
                      {history.length === 0 && (
                        <StyledTableRow>
                          <StyledTableCell
                            colSpan={HISTORY_COLUMNS}
                            sx={{ py: 2, textAlign: "center" }}
                          >
                            <Typography variant="body2" color="text.secondary">
                              Sin entregas registradas en esta planta.
                            </Typography>
                          </StyledTableCell>
                        </StyledTableRow>
                      )}

                      {history.map((item) => (
                        <StyledTableRow key={item.id}>
                          <StyledTableCell component="th" scope="row">
                            {item.equipment.name}
                          </StyledTableCell>
                          <StyledTableCell>
                            {stringYYYYMMDDToDDMMYYYY(item.deliveryDate)}
                          </StyledTableCell>
                          <StyledTableCell></StyledTableCell>
                          <StyledTableCell>{item.observations}</StyledTableCell>
                          <StyledTableCell>
                            <Image
                              src={item.signature}
                              alt={signatureAlt(epp, item)}
                              // Las firmas se guardan transparentes: con fondo
                              // blanco se leen también en el tema oscuro.
                              style={{
                                border: "1px solid #ccc",
                                background: "#fff",
                                objectFit: "contain",
                              }}
                              width={75}
                              height={50}
                            />
                          </StyledTableCell>
                          <StyledTableCell>{item.createBy?.name}</StyledTableCell>
                          <StyledTableCell align="center">
                            {item.createBy?.id === currentUserId && (
                              <IconButton
                                aria-label="Eliminar registro del historial"
                                data-dd-action-name="Eliminar entrega del historial"
                                size="small"
                                color="error"
                                onClick={() => confirmRemoveHistory(item.id)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            )}
                          </StyledTableCell>
                        </StyledTableRow>
                      ))}
                    </TableBody>
                  </Table>
                </BoneSkeleton>
              )}
            </Box>
          </Collapse>
        </StyledTableCell>
      </StyledTableRow>
      {confirmDialog}
    </>
  );
}

/**
 * Colaborador en celular: tarjeta con sus datos, descarga y el historial
 * desplegable como lista (en la tabla había que desplazarse de lado).
 */
function EppCard({ epp, manufacturingPlantId, currentUserId, onHistoryEmptied }: HistoryProps) {
  const [open, setOpen] = useState(false);
  const download = useDownloadEppFile(epp);
  const { history, status, loadHistory, confirmRemoveHistory, confirmDialog, isFirstLoad } =
    useEmployeeHistory({
      epp,
      manufacturingPlantId,
      onHistoryEmptied,
      open,
    });

  return (
    <Paper component="li" variant="outlined" sx={{ p: 2 }}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: "flex-start", justifyContent: "space-between" }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{epp.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            Cédula {epp.code}
          </Typography>
        </Box>
        <IconButton
          aria-label={`Descargar archivo de ${epp.name}`}
          data-dd-action-name="Descargar comprobante de entregas"
          onClick={() => download.mutate()}
          disabled={download.isPending}
          sx={{ color: "text.brand" }}
        >
          <SimCardDownloadIcon />
        </IconButton>
      </Stack>
      <Box
        component="dl"
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(64px, auto) 1fr",
          columnGap: 1.5,
          rowGap: 0.5,
          mt: 1,
          mb: 0,
          "& dt": { color: "text.secondary", typography: "body2" },
          "& dd": { m: 0, typography: "body2", overflowWrap: "anywhere" },
        }}
      >
        <dt>Cargo</dt>
        <dd>{epp.position.name}</dd>
        <dt>Área</dt>
        <dd>{epp.area.name}</dd>
      </Box>

      <Button
        fullWidth
        variant="outlined"
        aria-expanded={open}
        endIcon={open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
        onClick={() => setOpen(!open)}
        sx={{ mt: 1.5 }}
      >
        {open ? "Ocultar historial" : "Ver historial"}
      </Button>

      <Collapse in={open} timeout="auto" unmountOnExit>
        <Box sx={{ mt: 1.5 }} aria-busy={status === "loading"}>
          {isFirstLoad && (
            <BoneSkeleton
              name={HISTORY_BONES_NAME}
              bones={historyBones}
              loading
              label={HISTORY_LABEL}
            />
          )}
          {status === "error" && (
            <ErrorState
              size="small"
              title={
                history ? "No se pudo actualizar el historial" : "No se pudo cargar el historial"
              }
              onRetry={() => void loadHistory()}
            />
          )}
          {history?.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              Sin entregas registradas en esta planta.
            </Typography>
          )}
          {history && (
            <BoneSkeleton name={HISTORY_BONES_NAME} bones={historyBones} loading={false}>
              <Stack
                component="ul"
                spacing={1}
                aria-label={`Historial de entrega de ${epp.name}`}
                sx={{ listStyle: "none", m: 0, p: 0 }}
              >
                {history.map((item) => (
                  <Box
                    component="li"
                    key={item.id}
                    sx={{
                      display: "flex",
                      gap: 1.5,
                      alignItems: "center",
                      borderTop: 1,
                      borderColor: "divider",
                      pt: 1,
                    }}
                  >
                    <Image
                      src={item.signature}
                      alt={signatureAlt(epp, item)}
                      width={96}
                      height={64}
                      style={{
                        border: "1px solid #ccc",
                        background: "#fff",
                        objectFit: "contain",
                        flexShrink: 0,
                      }}
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {item.equipment.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {stringYYYYMMDDToDDMMYYYY(item.deliveryDate)}
                        {item.createBy?.name ? ` · ${item.createBy.name}` : ""}
                      </Typography>
                      {item.observations && (
                        <Typography variant="body2">{item.observations}</Typography>
                      )}
                    </Box>
                    {item.createBy?.id === currentUserId && (
                      <IconButton
                        aria-label="Eliminar registro del historial"
                        data-dd-action-name="Eliminar entrega del historial"
                        color="error"
                        onClick={() => confirmRemoveHistory(item.id)}
                      >
                        <DeleteIcon />
                      </IconButton>
                    )}
                  </Box>
                ))}
              </Stack>
            </BoneSkeleton>
          )}
        </Box>
      </Collapse>
      {confirmDialog}
    </Paper>
  );
}

interface Props {
  rows: Epp[];
  // Planta de la lista: el historial de cada fila se pide para esta planta.
  manufacturingPlantId: string;
  count: number;
  isLoading: boolean;
  /** 0-based */
  page: number;
  rowsPerPage: number;
  // Solo para el mensaje de "sin resultados".
  hasFilters: boolean;
  // Orden en la API (useTableSort): encabezados ordenables.
  sorting: TableSortControl;
  onPageChange: (page: number) => void;
  onRowsPerPageChange: (rowsPerPage: number) => void;
  onHistoryDeleted: () => void;
  // La consulta falló: sin filas se muestra ErrorState con "Reintentar".
  isError?: boolean;
  onRetry?: () => void;
}

/** Columnas que la API puede ordenar (misma lista blanca que el backend). */
export const EPP_SORT_OPTIONS: SortOption[] = [
  { key: "name", label: "Empleado", kind: "text" },
  { key: "code", label: "Cédula", kind: "number" },
  { key: "position", label: "Cargo", kind: "text" },
  { key: "area", label: "Área", kind: "text" },
];

export const EPP_DEFAULT_SORT: SortState = { orderBy: "name", order: "asc" };

// Tabla controlada: los filtros, el orden y la paginación los resuelve la API;
// aquí solo se muestra la página recibida.
export default function TableEpps({
  rows,
  manufacturingPlantId,
  count,
  isLoading,
  page,
  rowsPerPage,
  hasFilters,
  sorting,
  onPageChange,
  onRowsPerPageChange,
  onHistoryDeleted,
  isError = false,
  onRetry,
}: Props) {
  const currentUserId = useUserSessionStore((state) => state.id);
  // En celular, tarjetas: la tabla con historial anidado obligaba a
  // desplazarse de lado.
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  // Al cambiar de página o de filtro, las entregas nuevas entran escalonadas.
  // Uno por vista: al girar el celular, la otra vista no anima lo que ya se veía.
  const listRef = useStaggerNewItems<HTMLUListElement>(rows);
  const bodyRef = useStaggerNewItems<HTMLTableSectionElement>(rows);

  // Sin filas: vacío (con o sin filtros) o error con "Reintentar", con los
  // componentes compartidos. Sin planta todavía no se consulta: se pide
  // elegirla (antes decía "No hay registros de EPP para esta planta").
  const bodyState = !manufacturingPlantId ? (
    <EmptyState
      title="Elige una planta"
      description="Las entregas de EPP se consultan por planta."
      size="small"
    />
  ) : (
    <TableBodyState
      isError={isError}
      onRetry={onRetry}
      emptyTitle={hasFilters ? "Sin resultados" : "Sin entregas de EPP"}
      emptyDescription={
        hasFilters
          ? "No se encontraron resultados con los filtros actuales."
          : "No hay registros de EPP para esta planta."
      }
    />
  );

  // Primera carga (sin filas todavía): esqueleto a la medida. Al cambiar de
  // página o de filtro se conservan las filas con la barra arriba.
  if (isLoading && !rows.length) {
    return <BoneSkeleton name={BONES_NAME} bones={listBones} loading />;
  }

  return (
    <BoneSkeleton name={BONES_NAME} bones={listBones} loading={false}>
      <Paper aria-busy={isLoading}>
        <Box sx={{ height: 4 }}>
          {isLoading && <LinearProgress aria-label="Cargando entregas" />}
        </Box>
        {isPhone ? (
          <Box sx={{ p: 1.5 }}>
            {!rows.length ? (
              bodyState
            ) : (
              <Stack
                ref={listRef}
                component="ul"
                aria-label="Entregas de EPP por colaborador"
                spacing={1.5}
                sx={{ listStyle: "none", m: 0, p: 0 }}
              >
                {rows.map((epp) => (
                  <EppCard
                    key={`${manufacturingPlantId}-${epp.id}`}
                    epp={epp}
                    manufacturingPlantId={manufacturingPlantId}
                    currentUserId={currentUserId}
                    onHistoryEmptied={onHistoryDeleted}
                  />
                ))}
              </Stack>
            )}
          </Box>
        ) : (
          <TableContainer>
            <Table aria-label="Entregas de EPP por colaborador" size="small">
              <TableHead>
                <StyledTableRow>
                  <StyledTableCell />
                  {EPP_SORT_OPTIONS.map(({ key, label }) => (
                    <SortHeaderCell key={key} label={label} sortKey={key} sorting={sorting} />
                  ))}
                  <StyledTableCell align="center">Descargar archivo</StyledTableCell>
                </StyledTableRow>
              </TableHead>
              <TableBody ref={bodyRef}>
                {!rows.length && !isLoading && (
                  <StyledTableRow>
                    <StyledTableCell colSpan={6}>{bodyState}</StyledTableCell>
                  </StyledTableRow>
                )}

                {rows.map((epp) => (
                  <Row
                    // Con la planta en la llave, cambiar de planta descarta el
                    // historial cargado (un colaborador puede estar en varias).
                    key={`${manufacturingPlantId}-${epp.id}`}
                    epp={epp}
                    manufacturingPlantId={manufacturingPlantId}
                    currentUserId={currentUserId}
                    onHistoryEmptied={onHistoryDeleted}
                  />
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <TablePagination
          component="div"
          count={count}
          page={page}
          onPageChange={(_, newPage) => onPageChange(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(event) => onRowsPerPageChange(parseInt(event.target.value, 10))}
          rowsPerPageOptions={constants.pagination.rowsPerPageOptions}
          labelRowsPerPage="Filas por página"
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
          showFirstButton
          showLastButton
        />
      </Paper>
    </BoneSkeleton>
  );
}

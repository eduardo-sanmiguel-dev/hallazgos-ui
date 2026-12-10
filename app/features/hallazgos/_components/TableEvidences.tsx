import { Dispatch, SetStateAction, useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { Menu } from "@mui/material";
import { MenuItem } from "@mui/material";
import { ListItemIcon } from "@mui/material";
import { ListItemText } from "@mui/material";
import InfoIcon from "@mui/icons-material/Info";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { Stack } from "@mui/material";
import { Tooltip } from "@mui/material";
import AddAPhotoIcon from "@mui/icons-material/AddAPhoto";
import DeleteIcon from "@mui/icons-material/Delete";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutlineOutlined";
import PersonAddAlt1Icon from "@mui/icons-material/PersonAddAlt1";
import IconButton from "@mui/material/IconButton";
import { useMediaQuery } from "@mui/material";
import type { Theme } from "@mui/material/styles";

import { durantionToTime, notify, stringToDateWithTime, updatedDateLabel } from "@shared/utils";
import { StyledTableCell, StyledTableRow } from "@shared/components/TableDefault";
import { STATUS_CLOSED } from "@shared/constants";
import EvidencePreview from "./EvidencePreview";
import { canCrossfade, sharedElementTransition } from "@shared/utils/crossfade";
import { evidenceSharedElements, findEvidenceItem } from "../_lib/sharedEvidence";
import { useEmphasizeJustSaved } from "@hooks/useEmphasizeJustSaved";
import { markJustSaved } from "@shared/utils/justSaved";
import { useRouter } from "@shared/navigation";
import { toast } from "sonner";
import CloseEvidence from "./CloseEvidence";
import StartProcessEvidence from "./StartProcessEvidence";
import ReassignResponsiblesEvidence from "./ReassignResponsiblesEvidence";
import EvidenceCards, { responsiblesLabel } from "./EvidenceCards";
import { useEvidenceActions } from "./useEvidenceActions";
import { EvidencesService } from "@services";
import type { EvidenceRow } from "@interfaces";
import TableDefaultServer from "@shared/components/TableDefaultServer";
import { useConfirmDialog } from "@shared/components/ConfirmDialog";
import StatusChip, { EvidenceStatusChip } from "@shared/components/StatusChip";
import { DEADLINE_TONE } from "@shared/constants/semanticTones";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
  formatDayLabel,
  getDeadline,
  getPriorityLabel,
  getRemainingDays,
  getResolutionDays,
} from "@routes/hallazgos/_constants/priorityOptions";
import type { TableSortControl } from "@hooks/useTableSort";
import type { SortOption, SortState } from "@shared/utils";

// Clave de orden en la API de cada columna (misma posición que `columns`).
const sortKeys = [
  "id",
  "manufacturingPlant",
  "mainType",
  "secondaryType",
  "area",
  "zone",
  "process",
  "user",
  undefined,
  "status",
  "priority",
  "createdAt",
  undefined,
];

/** Columnas que la API puede ordenar (misma lista blanca que el backend). */
export const EVIDENCE_SORT_OPTIONS: SortOption[] = [
  { key: "id", label: "ID", kind: "number" },
  { key: "createdAt", label: "Fecha de registro", kind: "date" },
  { key: "updatedAt", label: "Fecha de actualización", kind: "date" },
  { key: "solutionDate", label: "Fecha de cierre", kind: "date" },
  { key: "manufacturingPlant", label: "Planta", kind: "text" },
  { key: "mainType", label: "Clasificación", kind: "text" },
  { key: "secondaryType", label: "Tipo", kind: "text" },
  { key: "area", label: "Zona", kind: "text" },
  { key: "zone", label: "Lugar", kind: "text" },
  { key: "process", label: "Proceso", kind: "text" },
  { key: "user", label: "Creado por", kind: "text" },
  { key: "status", label: "Estatus", kind: "text" },
  { key: "priority", label: "Prioridad (días para resolver)", kind: "number" },
];

export const EVIDENCE_DEFAULT_SORT: SortState = { orderBy: "id", order: "desc" };

const columns = [
  "ID",
  "Planta",
  "Clasificación",
  "Tipo",
  "Zona",
  "Lugar",
  "Processo",
  "Creado por",
  "Responsables",
  "Estatus",
  "Prioridad y \nTiempo restante / resolución (días)",
  "FR: fecha de registro\nFA: fecha de actualización\nFC: fecha de cierre",
  "Acciones",
];

// Ruta de la lista: clave de lo recién guardado para ella (markJustSaved).
const LIST_PATH = "/hallazgos";

interface Props {
  rows: EvidenceRow[];
  getData: () => void;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  rowsPerPage: number;
  setRowsPerPage: (rowsPerPage: number) => void;
  countEvidence: number;
  /** Hallazgo cuyo detalle se abre al aparecer en la lista (enlace). */
  openEvidenceId?: number;
  /** Al cerrar ese detalle: ya no se vuelve a abrir. */
  onCloseLinkedEvidence?: () => void;
  // Orden en la API (useTableSort): encabezados ordenables.
  sorting?: TableSortControl;
}

export default function TableEvidences({
  rows,
  getData,
  page,
  setPage,
  rowsPerPage,
  setRowsPerPage,
  countEvidence,
  openEvidenceId = 0,
  onCloseLinkedEvidence,
  sorting,
}: Props) {
  const [evidenceCurrent, setEvidenceCurrent] = useState<EvidenceRow | null>(null);
  const [idRow, setIdRow] = useState<number>(0);
  const [idRowProcess, setIdRowProcess] = useState<number>(0);
  const { confirm, confirmDialog } = useConfirmDialog();
  const [evidenceReassignCurrent, setEvidenceReassignCurrent] = useState<EvidenceRow | null>(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [menuRowId, setMenuRowId] = useState<number | null>(null);
  const actions = useEvidenceActions();
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  // El detalle abierto vino de una tarjeta o fila con shared element: se
  // abre y cierra sin el Slide, y al cerrar vuelve a su tarjeta.
  const [sharedDetails, setSharedDetails] = useState(false);
  const router = useRouter();
  // Lo recién creado (al volver del formulario) o lo que cambió con una
  // acción (iniciar, cerrar, reasignar, cancelar) se enfatiza al recargar la
  // lista. Si con los filtros ya no aparece, se avisa (antes desaparecía sin
  // más) y se ofrece verlo.
  useEmphasizeJustSaved(
    LIST_PATH,
    rows.map((row) => row.id),
    {
      find: (id) => findEvidenceItem(Number(id)),
      onMissing: ([id]) =>
        toast.info(`El hallazgo #${id} ya no aparece con los filtros aplicados`, {
          action: {
            label: "Ver",
            onClick: () => router.push(`${LIST_PATH}?evidenceId=${id}`),
          },
        }),
    },
  );
  /** Recarga la lista tras una acción sobre el hallazgo `id`. */
  const refreshAfterAction = (id: number) => {
    markJustSaved(LIST_PATH, id, "updated");
    getData();
  };

  /** Abre el detalle; con `origin` (algo dentro de la tarjeta o fila) viaja desde ahí. */
  const openDetails = (row: EvidenceRow, origin?: Element | null) => {
    if (!origin || !canCrossfade()) {
      setSharedDetails(false);
      setEvidenceCurrent(row);
      return;
    }
    sharedElementTransition({
      from: evidenceSharedElements(origin),
      update: () => {
        setSharedDetails(true);
        setEvidenceCurrent(row);
      },
    });
  };

  /** Cierra el detalle (`finish`) volviendo a su tarjeta o fila si vino de ahí. */
  const closeDetails = (finish: () => void) => {
    const id = evidenceCurrent?.id;
    if (!sharedDetails || !id) {
      finish();
      return;
    }
    sharedElementTransition({
      update: finish,
      to: () => evidenceSharedElements(findEvidenceItem(id)),
    });
  };

  // Enlace a un hallazgo (?evidenceId=): abre su detalle cuando llega en la
  // lista. Se vuelve a abrir si la tabla se monta de nuevo (al aplicar el
  // filtro) hasta que el usuario lo cierra.
  const [linkedSource, setLinkedSource] = useState<{
    id: number | undefined;
    rows: EvidenceRow[] | null;
  }>({ id: undefined, rows: null });
  if (linkedSource.id !== openEvidenceId || linkedSource.rows !== rows) {
    setLinkedSource({ id: openEvidenceId, rows });
    const row = openEvidenceId ? rows.find(({ id }) => id === openEvidenceId) : undefined;
    if (row) {
      setSharedDetails(false);
      setEvidenceCurrent(row);
    }
  }

  const removeMutation = useMutation({
    mutationFn: (id: number) => EvidencesService.remove(id),
    onSuccess: (_, id) => {
      notify("Hallazgo eliminado correctamente", true);
      refreshAfterAction(id);
    },
  });

  const removeEvidence = (id: number) => removeMutation.mutateAsync(id);

  // Antes los dos botones del aviso decían "Cancelar".
  const confirmRemoveEvidence = async (row: EvidenceRow) => {
    await confirm({
      title: "Confirmar cancelación",
      description: `¿Desea cancelar/eliminar el hallazgo #${row.id}?`,
      confirmLabel: "Cancelar hallazgo",
      cancelLabel: "Volver",
      tone: "danger",
      action: () => removeEvidence(row.id),
    });
  };

  const isActiveStatus = actions.isActive;

  const openActionsMenu = (event: React.MouseEvent<HTMLButtonElement>, rowId: number) => {
    setMenuAnchorEl(event.currentTarget);
    setMenuRowId(rowId);
  };

  const closeActionsMenu = () => {
    setMenuAnchorEl(null);
    setMenuRowId(null);
  };

  return (
    <>
      {idRow ? (
        <CloseEvidence
          evidenceCurrent={evidenceCurrent}
          isOpen={!!idRow}
          handleClose={(refresh) => {
            if (refresh) {
              refreshAfterAction(idRow);
            }
            setIdRow(0);
            setEvidenceCurrent(null);
          }}
          idRow={idRow}
        />
      ) : (
        <EvidencePreview
          evidenceCurrent={evidenceCurrent}
          sharedTransition={sharedDetails}
          handleClose={(refreshData) =>
            closeDetails(() => {
              if (evidenceCurrent?.id === openEvidenceId) {
                onCloseLinkedEvidence?.();
              }
              if (refreshData && evidenceCurrent) {
                refreshAfterAction(evidenceCurrent.id);
              }
              setEvidenceCurrent(null);
            })
          }
        />
      )}

      <StartProcessEvidence
        // Por hallazgo: sin key, la foto elegida para uno seguía al abrir otro.
        key={idRowProcess}
        isOpen={!!idRowProcess}
        idRow={idRowProcess}
        handleClose={(refresh) => {
          if (refresh) {
            refreshAfterAction(idRowProcess);
          }
          setIdRowProcess(0);
        }}
      />

      <ReassignResponsiblesEvidence
        isOpen={!!evidenceReassignCurrent}
        evidenceCurrent={evidenceReassignCurrent}
        handleClose={(refresh) => {
          if (refresh && evidenceReassignCurrent) {
            refreshAfterAction(evidenceReassignCurrent.id);
          }
          setEvidenceReassignCurrent(null);
        }}
      />

      {isPhone ? (
        <EvidenceCards
          rows={rows}
          actions={actions}
          onDetails={openDetails}
          onStart={(row) => setIdRowProcess(row.id)}
          onClose={(row) => {
            setIdRow(row.id);
            setEvidenceCurrent(row);
          }}
          onReassign={(row) => setEvidenceReassignCurrent(row)}
          onCancel={(row) => confirmRemoveEvidence(row)}
          isBusy={removeMutation.isPending}
          page={page}
          setPage={setPage}
          rowsPerPage={rowsPerPage}
          setRowsPerPage={setRowsPerPage}
          count={countEvidence}
        />
      ) : (
        <TableDefaultServer
          rows={rows}
          columns={columns}
          sorting={sorting}
          sortKeys={sortKeys}
          paintRows={(row: EvidenceRow) => (
            <StyledTableRow
              key={row.id}
              data-rum-action="Ver detalle de hallazgo"
              data-evidence-id={row.id}
              hover
              data-overdue={getDeadline(row)?.state === "overdue" || undefined}
              sx={{
                cursor: "pointer",
                // Von Restorff: lo vencido se distingue desde la orilla de la
                // fila, aunque la columna de plazo quede fuera de la pantalla.
                ...(getDeadline(row)?.state === "overdue" && {
                  // :first-child, no :first-of-type (también tomaría la primera td).
                  "& > :first-child": {
                    boxShadow: (theme) => `inset 4px 0 0 ${theme.palette.error.main}`,
                  },
                }),
              }}
              // RUM mostraba clics "muertos" en las filas: se esperaba que
              // abrieran el detalle. Se ignoran los clics en controles propios
              // (chip, menú de acciones y sus portales) y al seleccionar texto.
              onClick={(event) => {
                const target = event.target as HTMLElement;
                if (!event.currentTarget.contains(target)) return;
                if (target.closest("button, a, input, [role='button']")) return;
                if (window.getSelection()?.toString()) return;
                openDetails(row, event.currentTarget);
              }}
            >
              <StyledTableCell
                component="th"
                scope="row"
                data-shared-element="title"
                sx={{
                  width: 70,
                  minWidth: 70,
                  maxWidth: 70,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {row.id}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.manufacturingPlant.name}
              >
                {row.manufacturingPlant.name}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.mainType.name}
              >
                {row.mainType.name}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.secondaryType.name}
              >
                {row.secondaryType.name}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.zone.area?.name || "Sin zona"}
              >
                {row.zone.area?.name || "Sin zona"}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.zone.name}
              >
                {row.zone.name}
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={row.process?.name}
              >
                {row.process?.name}
              </StyledTableCell>
              <StyledTableCell>{row.user.name}</StyledTableCell>
              <StyledTableCell
                sx={{
                  width: 120,
                  minWidth: 120,
                  maxWidth: 120,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={responsiblesLabel(row)}
              >
                {responsiblesLabel(row)}
              </StyledTableCell>
              <StyledTableCell>
                {/* Vencido junto al estatus, no al final de la fila (antes en la
                  última columna, que en 1440 px queda cortada). */}
                <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
                  <EvidenceStatusChip
                    status={row.status}
                    onClick={(event) => openDetails(row, event.currentTarget)}
                    clickable
                    data-shared-element="status"
                  />
                  {(() => {
                    const deadline = getDeadline(row);
                    return (
                      deadline?.state === "overdue" && (
                        <StatusChip
                          label={`Vencido hace ${formatDayLabel(deadline.days)}`}
                          tone={DEADLINE_TONE.overdue}
                          size="small"
                          sx={{ fontWeight: 700 }}
                        />
                      )
                    );
                  })()}
                </Stack>
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  minWidth: 180,
                  width: 180,
                  maxWidth: 220,
                }}
              >
                <Stack
                  spacing={0.4}
                  sx={{
                    alignItems: "flex-start",
                    "& > span": {
                      whiteSpace: "nowrap",
                      lineHeight: 1.35,
                    },
                  }}
                >
                  {(() => {
                    const priorityLabel = getPriorityLabel(row.priorityDays);

                    if (priorityLabel === "Sin prioridad") {
                      return null;
                    }

                    return (
                      <span>
                        <b>Prioridad:</b> {priorityLabel}
                      </span>
                    );
                  })()}
                  {(() => {
                    if (row.status === STATUS_CLOSED) {
                      return null;
                    }

                    const remainingDays = getRemainingDays(row.createdAt, row.priorityDays);
                    const remainingDaysNumber = Number(remainingDays);

                    if (remainingDays === "N/A") {
                      return null;
                    }

                    // Vencido: ya lo dice el estatus.
                    if (remainingDaysNumber < 0) return null;

                    if (!Number.isNaN(remainingDaysNumber)) {
                      return (
                        <span>
                          <b>Tiempo restante:</b> {formatDayLabel(remainingDaysNumber)}
                        </span>
                      );
                    }

                    return (
                      <span>
                        <b>Tiempo restante:</b> {remainingDays}
                      </span>
                    );
                  })()}
                  {(() => {
                    if (row.status !== STATUS_CLOSED) {
                      return null;
                    }

                    const resolution = getResolutionDays(
                      row.createdAt,
                      row.solutionDate,
                      row.priorityDays,
                    );
                    // Tiempo exacto (antes solo en el menú de acciones).
                    const duration = durantionToTime(row);

                    return (
                      <>
                        {resolution && (
                          <span>
                            <b>Resuelto en:</b> {formatDayLabel(resolution.days)}
                          </span>
                        )}
                        {duration && (
                          <span>
                            <b>Duración:</b> {duration}
                          </span>
                        )}
                        {resolution && resolution.isOnTime !== null && (
                          <StatusChip
                            label={
                              resolution.isOnTime
                                ? "En tiempo"
                                : `Fuera de tiempo (${formatDayLabel(resolution.daysLate)})`
                            }
                            tone={DEADLINE_TONE[resolution.isOnTime ? "onTime" : "late"]}
                            size="small"
                            sx={{ mt: 0.25 }}
                          />
                        )}
                      </>
                    );
                  })()}
                </Stack>
              </StyledTableCell>
              <StyledTableCell
                sx={{
                  minWidth: 260,
                  width: 260,
                  maxWidth: 300,
                }}
              >
                <Stack
                  spacing={0.25}
                  sx={{
                    alignItems: "flex-start",
                    "& > span": {
                      whiteSpace: "nowrap",
                      lineHeight: 1.35,
                    },
                  }}
                >
                  <span>
                    <b>FR:</b> {stringToDateWithTime(row.createdAt)}
                  </span>
                  {/* Sin FA si no se ha editado (igual a FR). */}
                  {updatedDateLabel(row.createdAt, row.updatedAt) && (
                    <span>
                      <b>FA:</b> {updatedDateLabel(row.createdAt, row.updatedAt)}
                    </span>
                  )}
                  <span>
                    <b>FC:</b> {row.solutionDate ? stringToDateWithTime(row.solutionDate) : "-"}
                  </span>
                </Stack>
              </StyledTableCell>
              <StyledTableCell>
                {/* Cerrado y Cancelado ya no tienen acciones: el ojo deja claro
                  que solo queda consultar el detalle. Tamaño normal (40 px, antes
                  34): es la única acción de la fila, al final de ella. */}
                {!isActiveStatus(row) ? (
                  <Tooltip title="Ver detalles">
                    <IconButton
                      aria-label={`Ver detalles del hallazgo ${row.id}`}
                      onClick={(event) => openDetails(row, event.currentTarget)}
                    >
                      <VisibilityIcon />
                    </IconButton>
                  </Tooltip>
                ) : (
                  <IconButton
                    aria-label={`Acciones del hallazgo ${row.id}`}
                    aria-haspopup="menu"
                    onClick={(event) => openActionsMenu(event, row.id)}
                  >
                    <MoreVertIcon />
                  </IconButton>
                )}

                <Menu
                  anchorEl={menuAnchorEl}
                  open={menuRowId === row.id && Boolean(menuAnchorEl)}
                  onClose={closeActionsMenu}
                  anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                  transformOrigin={{ vertical: "top", horizontal: "left" }}
                >
                  <MenuItem
                    onClick={() => {
                      const origin = menuAnchorEl;
                      closeActionsMenu();
                      openDetails(row, origin);
                    }}
                  >
                    <ListItemIcon sx={{ color: "text.brand" }}>
                      <InfoIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>Ver detalles</ListItemText>
                  </MenuItem>

                  {actions.canStart(row) && (
                    <MenuItem
                      onClick={() => {
                        closeActionsMenu();
                        setIdRowProcess(row.id);
                      }}
                    >
                      <ListItemIcon sx={{ color: "info.main" }}>
                        <PlayCircleOutlineIcon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText>En progreso</ListItemText>
                    </MenuItem>
                  )}

                  {actions.canClose(row) && (
                    <MenuItem
                      onClick={() => {
                        closeActionsMenu();
                        setIdRow(row.id);
                        setEvidenceCurrent(row);
                      }}
                    >
                      <ListItemIcon sx={{ color: "warning.main" }}>
                        <AddAPhotoIcon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText>Cerrar hallazgo</ListItemText>
                    </MenuItem>
                  )}

                  {actions.canReassign(row) && (
                    <MenuItem
                      onClick={() => {
                        closeActionsMenu();
                        setEvidenceReassignCurrent(row);
                      }}
                    >
                      <ListItemIcon sx={{ color: "success.main" }}>
                        <PersonAddAlt1Icon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText>Reasignar</ListItemText>
                    </MenuItem>
                  )}

                  {actions.canCancel(row) && (
                    <MenuItem
                      onClick={() => {
                        closeActionsMenu();
                        void confirmRemoveEvidence(row);
                      }}
                      disabled={removeMutation.isPending}
                    >
                      <ListItemIcon sx={{ color: "error.main" }}>
                        <DeleteIcon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText>Cancelar</ListItemText>
                    </MenuItem>
                  )}
                </Menu>
              </StyledTableCell>
            </StyledTableRow>
          )}
          page={page}
          setPage={setPage}
          rowsPerPage={rowsPerPage}
          setRowsPerPage={setRowsPerPage}
          count={countEvidence}
        />
      )}
      {confirmDialog}
    </>
  );
}

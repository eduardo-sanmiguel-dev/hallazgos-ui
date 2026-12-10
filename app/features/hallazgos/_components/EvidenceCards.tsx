import { MouseEvent, useState } from "react";

import { Box } from "@mui/material";
import { Button } from "@mui/material";
import { IconButton } from "@mui/material";
import { Link } from "@mui/material";
import { Paper } from "@mui/material";
import { Stack } from "@mui/material";
import { TablePagination } from "@mui/material";
import { Typography } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";

import { constants } from "@constants";
import { useStaggerNewItems } from "@hooks/useStaggerNewItems";
import type { EvidenceRow } from "@interfaces";
import { EvidenceStatusChip } from "@shared/components/StatusChip";
import { TableBodyState } from "@shared/components/TableDefaultServer";
import TablePaginationActions from "@shared/components/TablePaginationActions";
import { getDeadline } from "@routes/hallazgos/_constants/priorityOptions";
import EvidenceDeadline from "./EvidenceDeadline";
import type { EvidenceActions } from "./useEvidenceActions";
import EvidenceActionsMenu, { EVIDENCE_ACTION_ICONS } from "./EvidenceActionsMenu";
import { nextStep, type EvidenceMenuAction } from "../_constants/evidenceActions";

export const responsiblesLabel = (row: EvidenceRow) =>
  (row.responsibles.length > 0 ? row.responsibles : row.supervisors)
    .map((person) => person.name)
    .join(", ");

interface Props {
  rows: EvidenceRow[];
  actions: EvidenceActions;
  // `origin`: elemento dentro de la tarjeta (shared element, ver _lib/sharedEvidence).
  /** Acción elegida (menú o botón de la tarjeta). `origin`: elemento dentro
   * de la tarjeta (shared element, ver _lib/sharedEvidence). */
  onAction: (action: EvidenceMenuAction, row: EvidenceRow, origin?: Element | null) => void;
  isBusy?: boolean;
  page: number;
  setPage: (page: number) => void;
  rowsPerPage: number;
  setRowsPerPage: (rowsPerPage: number) => void;
  count: number;
}

// Lista de hallazgos en celular (C1): en la tabla, el estatus y las acciones
// quedaban fuera de la pantalla. Cada tarjeta muestra lo necesario para
// decidir en campo y la acción principal (Iniciar o Cerrar) a la vista; el
// resto de las acciones van en "Más acciones".
export default function EvidenceCards({
  rows,
  actions,
  onAction,
  isBusy = false,
  page,
  setPage,
  rowsPerPage,
  setRowsPerPage,
  count,
}: Props) {
  const [menu, setMenu] = useState<{
    anchor: HTMLElement;
    row: EvidenceRow;
  } | null>(null);

  const openMenu = (event: MouseEvent<HTMLElement>, row: EvidenceRow) =>
    setMenu({ anchor: event.currentTarget, row });

  const closeMenu = () => setMenu(null);
  // Al cambiar de página o de filtro, las tarjetas nuevas entran escalonadas.
  const listRef = useStaggerNewItems<HTMLUListElement>(rows);

  return (
    <Box>
      {rows.length === 0 ? (
        <Paper variant="outlined">
          <TableBodyState />
        </Paper>
      ) : (
        <Stack
          ref={listRef}
          component="ul"
          aria-label="Hallazgos"
          spacing={1.5}
          sx={{ listStyle: "none", m: 0, p: 0 }}
        >
          {rows.map((row) => {
            const primary = nextStep(actions, row);
            const responsibles = responsiblesLabel(row);
            const deadline = getDeadline(row);
            const overdue = deadline?.state === "overdue";

            return (
              <Paper
                key={row.id}
                data-rum-action="Ver detalle de hallazgo"
                data-evidence-id={row.id}
                data-shared-container=""
                component="li"
                variant="outlined"
                aria-label={`Hallazgo ${row.id}`}
                data-overdue={overdue || undefined}
                sx={{
                  p: 2,
                  cursor: "pointer",
                  // Von Restorff: la tarjeta vencida se distingue de lejos
                  // (borde rojo a la izquierda); el texto lo dice en «Plazo».
                  ...(overdue && { borderLeft: 4, borderLeftColor: "error.main" }),
                }}
                // Como en la tabla: tocar la tarjeta abre el detalle, salvo
                // en sus botones.
                onClick={(event) => {
                  const target = event.target as HTMLElement;
                  if (target.closest("button, a, [role='button']")) return;
                  onAction("details", row, event.currentTarget);
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Link
                    component="button"
                    variant="subtitle1"
                    underline="hover"
                    onClick={(event) => onAction("details", row, event.currentTarget)}
                    data-shared-element="title"
                    sx={{ fontWeight: 700, color: "text.primary" }}
                  >
                    Hallazgo #{row.id}
                  </Link>
                  <EvidenceStatusChip
                    status={row.status}
                    size="small"
                    data-shared-element="status"
                  />
                </Stack>

                <Typography
                  variant="body2"
                  component="p"
                  sx={{ mt: 0.5, fontWeight: 700, overflowWrap: "anywhere" }}
                >
                  {row.secondaryType.name}
                </Typography>

                <Box
                  component="dl"
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "minmax(96px, auto) 1fr",
                    columnGap: 1.5,
                    rowGap: 0.75,
                    mt: 1.5,
                    mb: 0,
                    "& dt": { color: "text.secondary", typography: "body2" },
                    "& dd": {
                      m: 0,
                      typography: "body2",
                      overflowWrap: "anywhere",
                    },
                  }}
                >
                  <dt>Lugar</dt>
                  <dd>
                    {row.zone.name}
                    {row.zone.area?.name ? ` (${row.zone.area.name})` : ""}
                  </dd>
                  <dt>Responsable</dt>
                  <dd>{responsibles || "-"}</dd>
                  {deadline && (
                    <>
                      <dt>Plazo</dt>
                      <dd>
                        <EvidenceDeadline deadline={deadline} />
                      </dd>
                    </>
                  )}
                </Box>

                <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                  {primary && (
                    // Con borde, no relleno: con varias tarjetas eran muchos
                    // bloques verdes iguales y ninguno destacaba; el relleno
                    // queda para la acción principal de la pantalla («Nuevo»).
                    <Button
                      variant="outlined"
                      fullWidth
                      startIcon={
                        primary === "start" ? (
                          <EVIDENCE_ACTION_ICONS.start />
                        ) : (
                          <EVIDENCE_ACTION_ICONS.close />
                        )
                      }
                      onClick={() => onAction(primary, row)}
                    >
                      {primary === "start" ? "Iniciar" : "Cerrar"}
                    </Button>
                  )}
                  <IconButton
                    aria-label={`Más acciones del hallazgo ${row.id}`}
                    aria-haspopup="menu"
                    onClick={(event) => openMenu(event, row)}
                    sx={{ ml: primary ? 0 : "auto" }}
                  >
                    <MoreVertIcon />
                  </IconButton>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      <EvidenceActionsMenu
        row={menu?.row ?? null}
        anchorEl={menu?.anchor ?? null}
        actions={actions}
        primaryOutside
        align="right"
        busy={isBusy}
        onDismiss={closeMenu}
        onSelect={onAction}
      />

      <TablePagination
        component="div"
        count={count}
        page={page}
        rowsPerPage={rowsPerPage}
        rowsPerPageOptions={constants.pagination.rowsPerPageOptions}
        onPageChange={(_, nextPage) => setPage(nextPage)}
        onRowsPerPageChange={(event) => {
          setRowsPerPage(parseInt(event.target.value, 10));
          setPage(0);
        }}
        ActionsComponent={TablePaginationActions}
      />
    </Box>
  );
}

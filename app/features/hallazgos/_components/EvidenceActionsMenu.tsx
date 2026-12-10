import { Fragment } from "react";

import { Divider } from "@mui/material";
import { ListItemIcon } from "@mui/material";
import { ListItemText } from "@mui/material";
import { ListSubheader } from "@mui/material";
import { Menu } from "@mui/material";
import { MenuItem } from "@mui/material";
import { alpha } from "@mui/material/styles";
import BlockRoundedIcon from "@mui/icons-material/BlockRounded";
import GroupAddRoundedIcon from "@mui/icons-material/GroupAddRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import TaskAltRoundedIcon from "@mui/icons-material/TaskAltRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";

import type { EvidenceRow } from "@interfaces";
import {
  evidenceMenuSections,
  nextStep,
  type EvidenceActions,
  type EvidenceMenuAction,
} from "../_constants/evidenceActions";

// Antes cada opción tenía un color distinto (verde, azul, naranja, verde,
// rojo) y el color no decía nada; "Cerrar" usaba una cámara y "Cancelar" un
// bote de basura (el hallazgo no se borra: pasa a Cancelado). Ahora los
// íconos son neutros y de una familia; el color queda para el siguiente paso
// (primario) y para lo irreversible (rojo, aparte y al final).
const OPTIONS: Record<
  EvidenceMenuAction,
  { label: string; Icon: typeof PlayArrowRoundedIcon; rum: string }
> = {
  start: {
    label: "Iniciar proceso",
    Icon: PlayArrowRoundedIcon,
    rum: "Iniciar proceso del hallazgo",
  },
  close: { label: "Cerrar hallazgo", Icon: TaskAltRoundedIcon, rum: "Cerrar hallazgo" },
  reassign: {
    label: "Reasignar responsables",
    Icon: GroupAddRoundedIcon,
    rum: "Reasignar responsables del hallazgo",
  },
  details: { label: "Ver detalle", Icon: VisibilityRoundedIcon, rum: "Ver detalle de hallazgo" },
  cancel: { label: "Cancelar hallazgo", Icon: BlockRoundedIcon, rum: "Cancelar hallazgo" },
};

/** Íconos de las mismas acciones fuera del menú (botón de la tarjeta). */
export const EVIDENCE_ACTION_ICONS = {
  start: PlayArrowRoundedIcon,
  close: TaskAltRoundedIcon,
  details: VisibilityRoundedIcon,
} as const;

interface Props {
  /** Hallazgo del menú abierto; null lo cierra. */
  row: EvidenceRow | null;
  anchorEl: HTMLElement | null;
  actions: EvidenceActions;
  /** El siguiente paso ya está a la vista como botón: no se repite. */
  primaryOutside?: boolean;
  /** Hacia dónde se alinea con su botón (el ⋮ de la tarjeta va a la derecha). */
  align?: "left" | "right";
  /** Una cancelación en curso: no se ofrece otra. */
  busy?: boolean;
  onDismiss: () => void;
  /** `origin`: el botón que abrió el menú (para crecer desde él). */
  onSelect: (action: EvidenceMenuAction, row: EvidenceRow, origin: HTMLElement | null) => void;
}

/** Menú de acciones de un hallazgo, el mismo en la tabla y en las tarjetas. */
export default function EvidenceActionsMenu({
  row,
  anchorEl,
  actions,
  primaryOutside = false,
  align = "left",
  busy = false,
  onDismiss,
  onSelect,
}: Props) {
  const sections = row ? evidenceMenuSections(actions, row, { primaryOutside }) : [];
  const emphasized = row && !primaryOutside ? nextStep(actions, row) : null;

  return (
    <Menu
      anchorEl={anchorEl}
      open={!!row && !!anchorEl}
      onClose={onDismiss}
      anchorOrigin={{ vertical: "bottom", horizontal: align }}
      transformOrigin={{ vertical: "top", horizontal: align }}
      slotProps={{
        list: { "aria-label": row ? `Acciones del hallazgo ${row.id}` : undefined, dense: false },
        paper: { sx: { minWidth: 248 } },
      }}
    >
      {row && (
        // A qué hallazgo afecta lo que se elija (no se enfoca ni se elige).
        <ListSubheader
          disableSticky
          sx={{
            lineHeight: 2.25,
            fontSize: "0.75rem",
            fontWeight: 600,
            color: "text.secondary",
            backgroundColor: "transparent",
          }}
        >
          Hallazgo #{row.id} · {row.status}
        </ListSubheader>
      )}
      {row &&
        sections.map((section, index) => (
          <Fragment key={section.join()}>
            {index > 0 && <Divider sx={{ my: 0.5 }} />}
            {section.map((action) => {
              const { label, Icon, rum } = OPTIONS[action];
              const destructive = action === "cancel";
              const primary = action === emphasized;
              return (
                <MenuItem
                  key={action}
                  data-action={action}
                  data-emphasis={primary ? "next-step" : destructive ? "destructive" : undefined}
                  data-dd-action-name={rum}
                  disabled={destructive && busy}
                  onClick={() => {
                    const origin = anchorEl;
                    onDismiss();
                    onSelect(action, row, origin);
                  }}
                  sx={(theme) => ({
                    gap: 0.5,
                    ...(destructive && {
                      color: "error.main",
                      "&:hover, &.Mui-focusVisible": {
                        backgroundColor: alpha(
                          theme.palette.error.main,
                          theme.palette.action.hoverOpacity * 1.5,
                        ),
                      },
                    }),
                  })}
                >
                  <ListItemIcon
                    sx={{
                      color: destructive ? "inherit" : primary ? "primary.main" : "text.secondary",
                    }}
                  >
                    <Icon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    slotProps={{ primary: { sx: { fontWeight: primary ? 600 : undefined } } }}
                  >
                    {label}
                  </ListItemText>
                </MenuItem>
              );
            })}
          </Fragment>
        ))}
    </Menu>
  );
}

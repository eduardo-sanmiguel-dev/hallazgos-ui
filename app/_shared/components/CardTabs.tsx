import { ReactElement } from "react";

import { Box, Tab, Tabs, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";

import { primarySoftBackground, primaryTextColor } from "../../theme";

export interface CardTabItem {
  title: string;
  icon: ReactElement;
  // Qué hay en la pestaña, en una frase (se oculta en celular).
  description: string;
}

interface Props {
  items: CardTabItem[];
  value: number;
  onChange: (index: number) => void;
  // Prefijo de los ids: `<idPrefix>-tab-N` y el panel `<idPrefix>-panel-N`.
  idPrefix: string;
  // Nombre del grupo de pestañas para lectores de pantalla.
  ariaLabel: string;
  // Texto visible sobre las tarjetas (p. ej. "Elige qué analizar").
  heading: string;
}

/**
 * Pestañas como tarjetas seleccionables: ícono, nombre y qué contiene. Antes
 * (en EPP) eran pestañas de texto sobre el fondo gris y quien no conocía la
 * pantalla no veía que había más. Siguen siendo pestañas (`Tabs`): flechas
 * del teclado, `role="tab"` y `aria-controls`. Se usan en EPP, el
 * dashboard y Gemba Walk; el cambio va con crossfade (`@shared/utils/crossfade`).
 */
export default function CardTabs({ items, value, onChange, idPrefix, ariaLabel, heading }: Props) {
  return (
    // Nombre propio en el crossfade: si cambia de lugar (p. ej. otra
    // cabecera más alta), el navegador lo desliza en vez de fundir dos copias
    // desfasadas. Debe ser único: una sola CardTabs por pantalla.
    <Box sx={{ mb: 2, viewTransitionName: "card-tabs" }}>
      <Typography
        variant="subtitle2"
        component="p"
        sx={{ color: "text.secondary", fontWeight: 700, mb: 1 }}
      >
        {heading}
      </Typography>
      <Tabs
        value={value}
        onChange={(_, next: number) => onChange(next)}
        aria-label={ariaLabel}
        variant="fullWidth"
        slotProps={{ indicator: { sx: { display: "none" } } }}
        sx={{
          minHeight: 0,
          // Sin recortar la sombra del enfoque ni el borde.
          overflow: "visible",
          "& .MuiTabs-scroller": { overflow: "visible !important" },
          "& .MuiTabs-list": { gap: { xs: 1, sm: 1.5 } },
        }}
      >
        {items.map((item, index) => {
          const descriptionId = `${idPrefix}-tab-${index}-description`;

          return (
            <Tab
              key={item.title}
              id={`${idPrefix}-tab-${index}`}
              aria-controls={`${idPrefix}-panel-${index}`}
              // El nombre es el título; la frase, su descripción.
              aria-label={item.title}
              aria-describedby={descriptionId}
              label={
                <Box
                  sx={{
                    display: "flex",
                    flexDirection: { xs: "column", sm: "row" },
                    alignItems: "center",
                    gap: { xs: 0.5, sm: 1.5 },
                    width: "100%",
                    textAlign: { xs: "center", sm: "left" },
                  }}
                >
                  <Box
                    className="card-tab-icon"
                    aria-hidden
                    sx={{
                      display: "grid",
                      placeItems: "center",
                      width: { xs: 36, sm: 44 },
                      height: { xs: 36, sm: 44 },
                      flexShrink: 0,
                      borderRadius: "50%",
                      "& svg": { fontSize: { xs: 20, sm: 24 } },
                    }}
                  >
                    {item.icon}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      className="card-tab-title"
                      component="span"
                      sx={{
                        display: "block",
                        fontWeight: 700,
                        fontSize: { xs: "0.875rem", sm: "1rem" },
                        lineHeight: 1.3,
                      }}
                    >
                      {item.title}
                    </Typography>
                    <Typography
                      id={descriptionId}
                      component="span"
                      variant="body2"
                      sx={{
                        display: { xs: "none", sm: "block" },
                        color: "text.secondary",
                        lineHeight: 1.35,
                      }}
                    >
                      {item.description}
                    </Typography>
                  </Box>
                </Box>
              }
              sx={(theme) => ({
                flex: 1,
                minWidth: 0,
                maxWidth: "none",
                minHeight: { xs: 76, sm: 80 },
                px: { xs: 1, sm: 2 },
                py: 1.5,
                alignItems: "stretch",
                textTransform: "none",
                opacity: 1,
                color: "text.primary",
                borderRadius: 2,
                border: `1px solid ${theme.palette.divider}`,
                backgroundColor: theme.palette.background.paper,
                boxShadow: theme.shadows[1],
                transition: theme.transitions.create(
                  ["border-color", "background-color", "box-shadow"],
                  { duration: theme.transitions.duration.shorter },
                ),
                "& .card-tab-icon": {
                  color: primaryTextColor(theme),
                  backgroundColor: alpha(theme.palette.primary.main, 0.12),
                },
                "&:hover": {
                  borderColor: theme.palette.primary.main,
                  boxShadow: theme.shadows[3],
                },
                // Elegida: borde de 2 px (sin mover el contenido), fondo
                // verde tenue e ícono relleno.
                "&.Mui-selected": {
                  color: "text.primary",
                  borderColor: theme.palette.primary.main,
                  boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}, ${theme.shadows[2]}`,
                  backgroundColor: primarySoftBackground(theme),
                  "& .card-tab-title": { color: primaryTextColor(theme) },
                  "& .card-tab-icon": {
                    color: theme.palette.primary.contrastText,
                    backgroundColor: theme.palette.primary.main,
                  },
                },
              })}
            />
          );
        })}
      </Tabs>
    </Box>
  );
}

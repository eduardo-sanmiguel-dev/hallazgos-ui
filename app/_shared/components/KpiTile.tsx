import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";

import { Box, Paper, Tooltip, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowDropUpIcon from "@mui/icons-material/ArrowDropUp";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import RemoveIcon from "@mui/icons-material/Remove";

import { accentCard } from "@shared/utils/accentCard";
import { canAnimateEnter, ENTER_EASING, PAGE_ENTER_ANIMATION_ID } from "@shared/utils/pageEnter";
import { rollingChars } from "@shared/utils/rollingDigits";

const formatNumber = (value: number, decimals = 0) =>
  value.toLocaleString("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

// Qué significa que el valor suba: "good" (verde), "bad" (rojo) o "neutral".
type Polarity = "good" | "bad" | "neutral";

export interface KpiDelta {
  current: number;
  previous: number;
  // "relative": variación % (montos, cantidades). "points": diferencia en
  // puntos porcentuales (para indicadores que ya son %).
  mode: "relative" | "points";
  polarity: Polarity;
  comparedTo: string;
}

interface Props {
  label: string;
  value: string;
  caption?: ReactNode;
  delta?: KpiDelta;
  // Ícono del indicador (en un círculo verde tenue, arriba a la derecha).
  icon?: ReactNode;
}

const deltaText = ({ current, previous, mode }: KpiDelta) => {
  if (mode === "points") {
    const diff = current - previous;
    return { diff, text: `${formatNumber(Math.abs(diff), 1)} pts` };
  }

  if (!previous) return { diff: current, text: current ? "nuevo" : "sin cambio" };

  const diff = ((current - previous) / previous) * 100;
  return { diff, text: `${formatNumber(Math.abs(diff), 1)}%` };
};

function DeltaRow({ delta }: { delta: KpiDelta }) {
  const { diff, text } = deltaText(delta);
  const direction = Math.abs(diff) < 0.05 ? 0 : Math.sign(diff);

  const tone =
    direction === 0 || delta.polarity === "neutral"
      ? "neutral"
      : direction > 0 === (delta.polarity === "good")
        ? "success"
        : "error";

  const Icon = direction > 0 ? ArrowDropUpIcon : direction < 0 ? ArrowDropDownIcon : RemoveIcon;

  const verb = direction > 0 ? "Subió" : direction < 0 ? "Bajó" : "Sin cambio";

  return (
    <Box
      // Con dos indicadores por fila (celular), "vs …" baja de renglón en
      // lugar de salirse de la tarjeta.
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 0.5,
        minHeight: 24,
      }}
      aria-label={`${verb} ${direction === 0 ? "" : text} contra ${delta.comparedTo}`}
    >
      {/* Variación en una pastilla del tono (verde, rojo o gris). */}
      <Box
        sx={(theme) => {
          const color =
            tone === "neutral" ? theme.palette.text.secondary : theme.palette[tone].main;
          return {
            display: "inline-flex",
            alignItems: "center",
            pr: 0.75,
            borderRadius: 999,
            color: tone === "neutral" ? "text.secondary" : `${tone}.main`,
            backgroundColor: alpha(color, 0.12),
            fontWeight: 700,
            fontSize: "0.8125rem",
            lineHeight: 1.6,
          };
        }}
      >
        <Icon fontSize="small" aria-hidden />
        {direction === 0 ? "Sin cambio" : text}
      </Box>
      {/* El rango ya está bajo el título de la página; aquí, corto (antes
          "vs 31 ago – 29 sep 2026" en cada indicador, dos renglones en
          celular). El rango completo, en el tooltip. */}
      <Tooltip title={`Comparado con ${delta.comparedTo}`}>
        <Typography variant="caption" color="text.secondary">
          vs periodo anterior
        </Typography>
      </Tooltip>
    </Box>
  );
}

const VALUE_LINE_HEIGHT = 1.15;
export const DIGIT_ROLL_MS = 600;

// Solo para lectores de pantalla.
const visuallyHidden = {
  border: 0,
  clip: "rect(0 0 0 0)",
  height: "1px",
  margin: "-1px",
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: "1px",
} as const;

// Cada dígito es una columna 0–9 (en ::before, fuera del texto) que se
// desplaza con transform hasta el dígito actual: gira al cargar (desde 0) y
// cada vez que el valor cambia (periodo, planta). Con "reducir movimiento",
// cambia sin transición.
const digitSx = {
  display: "inline-block",
  height: `${VALUE_LINE_HEIGHT}em`,
  overflow: "hidden",
  textAlign: "center",
  "&::before": {
    content: '"0\\A 1\\A 2\\A 3\\A 4\\A 5\\A 6\\A 7\\A 8\\A 9"',
    display: "block",
    whiteSpace: "pre",
    transform: `translateY(calc(var(--digit) * -${VALUE_LINE_HEIGHT}em))`,
    transition: `transform ${DIGIT_ROLL_MS}ms ${ENTER_EASING}`,
    "@media (prefers-reduced-motion: reduce)": { transition: "none" },
  },
} as const;

function RollingValue({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Al montar, los dígitos esperan en 0 y giran hasta su valor cuando la
  // tarjeta termina de entrar (las dos animaciones juntas no se distinguen).
  // Con la pestaña oculta o "reducir movimiento", aparecen ya en su lugar.
  const [settled, setSettled] = useState(() => !canAnimateEnter());

  useEffect(() => {
    if (settled) return;
    let cancelled = false;
    // Un cuadro después: la entrada de la tarjeta se arranca en el efecto de
    // la página, que corre después que este.
    const frame = requestAnimationFrame(() => {
      const card = ref.current?.closest(".MuiPaper-root");
      const entering = (card?.getAnimations() ?? []).filter(
        (animation) => animation.id === PAGE_ENTER_ANIMATION_ID,
      );
      void Promise.allSettled(entering.map((animation) => animation.finished)).then(() => {
        if (!cancelled) setSettled(true);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [settled]);

  return (
    <>
      {/* El lector de pantalla lee el valor final una vez, no las columnas. */}
      <Box component="span" sx={visuallyHidden}>
        {value}
      </Box>
      <Box ref={ref} component="span" aria-hidden data-rolling-value sx={{ display: "flex" }}>
        {rollingChars(value).map((item) =>
          "digit" in item ? (
            <Box
              key={item.key}
              component="span"
              data-digit={item.digit}
              sx={digitSx}
              style={{ "--digit": settled ? item.digit : 0 } as CSSProperties}
            />
          ) : (
            <Box key={item.key} component="span" sx={{ whiteSpace: "pre" }}>
              {item.char}
            </Box>
          ),
        )}
      </Box>
    </>
  );
}

// Indicador principal de un tablero (dashboard, análisis EPP): un número,
// su variación contra el periodo anterior y contexto.
export default function KpiTile({ label, value, caption, delta, icon }: Props) {
  return (
    <Paper
      variant="outlined"
      sx={(theme) => ({
        p: 2,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        ...accentCard(theme),
      })}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
          {label}
        </Typography>
        {icon && (
          <Box
            aria-hidden
            sx={(theme) => ({
              display: { xs: "none", sm: "grid" },
              placeItems: "center",
              width: 36,
              height: 36,
              flexShrink: 0,
              borderRadius: "50%",
              color: "primary.main",
              backgroundColor: alpha(theme.palette.primary.main, 0.12),
              "& svg": { fontSize: 20 },
            })}
          >
            {icon}
          </Box>
        )}
      </Box>
      <Typography
        component="p"
        sx={{
          fontSize: { xs: "1.75rem", md: "2rem" },
          fontWeight: 700,
          lineHeight: VALUE_LINE_HEIGHT,
          color: "text.primary",
          // Mismo ancho para cada dígito: el número no "baila" al girar.
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <RollingValue value={value} />
      </Typography>
      {delta && <DeltaRow delta={delta} />}
      {caption && (
        <Typography variant="caption" color="text.secondary">
          {caption}
        </Typography>
      )}
    </Paper>
  );
}

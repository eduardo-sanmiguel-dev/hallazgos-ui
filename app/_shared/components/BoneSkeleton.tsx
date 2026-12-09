import { ReactNode } from "react";

import { Skeleton } from "boneyard-js/react";
import type { ResponsiveBones } from "boneyard-js";

import { Box } from "@mui/material";
import { GlobalStyles } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";

// Esqueleto "a la medida" de una pantalla: en lugar de bloques genéricos
// (Skeletons.tsx), dibuja cada texto, campo y botón donde va a quedar, con
// las posiciones medidas de la pantalla real en cada ancho (boneyard).
//
// Las posiciones (`*.bones.json`, junto a la pantalla) se generan con
// `pnpm bones` (e2e/bones/capture.bones.ts). Si cambia el diseño de la
// pantalla hay que volver a generarlas; la prueba e2e de cada esqueleto
// avisa cuando ya no coinciden.
//
// La misma pantalla usa el componente dos veces: `loading` sin hijos
// mientras carga y `loading={false}` con el contenido ya listo, para que la
// captura encuentre la pantalla real con su nombre.

interface BoneSkeletonProps {
  // Nombre de la captura (`data-boneyard`), igual que en capture.bones.ts.
  name: string;
  bones: ResponsiveBones;
  loading: boolean;
  label?: string;
  children?: ReactNode;
}

// Mismo pulso que el Skeleton de MUI, para que se vea igual que los demás
// esqueletos de la app. Sin animación si el sistema pide menos movimiento.
const pulseStyles = (
  <GlobalStyles
    styles={{
      "@keyframes app-bone-pulse": {
        "0%": { opacity: 1 },
        "50%": { opacity: 0.4 },
        "100%": { opacity: 1 },
      },
      ".app-bone": { animation: "app-bone-pulse 2s ease-in-out 0.5s infinite" },
      "@media (prefers-reduced-motion: reduce)": { ".app-bone": { animation: "none" } },
    }}
  />
);

export default function BoneSkeleton({
  name,
  bones,
  loading,
  label = "Cargando…",
  children,
}: BoneSkeletonProps) {
  const theme = useTheme();
  // El color del Skeleton de MUI. boneyard solo reconoce el modo oscuro por
  // una clase `.dark`, que esta app no usa: el color sale del tema activo.
  const color = alpha(theme.palette.text.primary, theme.palette.mode === "light" ? 0.11 : 0.13);

  const skeleton = (
    <Skeleton
      name={name}
      initialBones={bones}
      loading={loading}
      color={color}
      darkColor={color}
      animate="solid"
      boneClass="app-bone"
      // Las capturas se toman por ancho de ventana; el contenedor es más
      // angosto que ella (menú lateral, ancho máximo de los formularios).
      select="viewport"
    >
      {loading ? null : children}
    </Skeleton>
  );

  if (!loading) return skeleton;

  return (
    <Box component="output" aria-live="polite" aria-label={label} sx={{ display: "block" }}>
      {pulseStyles}
      {skeleton}
    </Box>
  );
}

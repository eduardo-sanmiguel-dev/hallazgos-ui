import { ReactNode } from "react";

import { Box } from "@mui/material";
import type { ResponsiveBones } from "boneyard-js";

import BoneSkeleton from "./BoneSkeleton";

// Ancho máximo de una pantalla de formulario, centrada (como Hallazgos,
// Gemba Walk e Inspección de extintores): en escritorio los campos no se
// estiran a toda la pantalla y el título queda alineado con las secciones.
export const FORM_MAX_WIDTH = 960;

// Esqueleto a la medida de un formulario de edición (BoneSkeleton), medido
// con `pnpm bones`.
export interface FormBones {
  name: string;
  data: ResponsiveBones;
}

interface FormContainerProps {
  children?: ReactNode;
  // Con `bones`, el formulario se mide para su esqueleto y, con `loading`,
  // se muestra el esqueleto en su lugar (EditRecordState). Va dentro del
  // ancho máximo: los huesos se ubican en % de este ancho.
  bones?: FormBones;
  loading?: boolean;
}

export default function FormContainer({ children, bones, loading = false }: FormContainerProps) {
  return (
    <Box sx={{ maxWidth: FORM_MAX_WIDTH, mx: "auto" }}>
      {bones ? (
        <BoneSkeleton name={bones.name} bones={bones.data} loading={loading}>
          {children}
        </BoneSkeleton>
      ) : (
        children
      )}
    </Box>
  );
}

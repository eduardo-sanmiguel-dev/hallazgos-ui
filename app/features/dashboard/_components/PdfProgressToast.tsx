import { LinearProgress } from "@mui/material";
import { Stack } from "@mui/material";
import { Typography } from "@mui/material";

import {
  PDF_PROGRESS_TITLE,
  pdfProgressLabel,
  pdfProgressPercent,
  type PdfProgress,
} from "../_lib/pdfProgress";

/** Contenido del aviso mientras se arma el informe: el paso y su avance. */
export default function PdfProgressToast({ progress }: { progress: PdfProgress }) {
  const percent = pdfProgressPercent(progress);
  return (
    <Stack spacing={0.75} sx={{ width: "100%", minWidth: 220 }} data-pdf-step={progress.step}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {PDF_PROGRESS_TITLE}
      </Typography>
      <Typography variant="body2">{pdfProgressLabel(progress)}</Typography>
      <LinearProgress
        aria-label="Avance del informe"
        variant={percent === null ? "indeterminate" : "determinate"}
        value={percent ?? undefined}
      />
    </Stack>
  );
}

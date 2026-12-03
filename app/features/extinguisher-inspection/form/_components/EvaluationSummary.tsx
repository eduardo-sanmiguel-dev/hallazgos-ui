import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";

import StatusChip from "@shared/components/StatusChip";
import {
  LocalEvaluation,
  evaluationElementId,
  formatEvaluationDate,
  noveltyCounts,
} from "../_lib/evaluation";

interface EvaluationSummaryProps {
  evaluation: LocalEvaluation;
  expandEvaluation: (uid: string) => void;
}

/**
 * Evaluación contraída: una línea con el extintor, su resultado y sus fechas,
 * y "Editar" para abrir la tarjeta completa (EvaluationCard).
 *
 * Una inspección llega a 30–40 extintores y casi nunca se corrige uno ya
 * evaluado: pintar todas las tarjetas (dos calendarios y diez conceptos
 * cada una) bloqueaba segundos la pantalla en tablets. Así solo se pinta
 * completa la que se está llenando.
 */
export const EvaluationSummary = ({ evaluation, expandEvaluation }: EvaluationSummaryProps) => {
  const { nonCompliant, notApplicable } = noveltyCounts(evaluation);
  const nextRecharge = formatEvaluationDate(evaluation.nextRechargeDate);
  const maintenance = formatEvaluationDate(evaluation.maintenanceDate);

  return (
    <Paper
      id={evaluationElementId(evaluation.uid)}
      component="section"
      aria-label={`Evaluación del extintor ${evaluation.extinguisherNumber}`}
      variant="outlined"
      sx={(theme) => ({
        px: { xs: 1.5, sm: 2 },
        py: 1.25,
        borderRadius: 2,
        // Misma franja que la tarjeta completa: rojo si algo no cumple.
        borderLeft: `6px solid ${
          nonCompliant ? theme.palette.error.main : theme.palette.success.main
        }`,
      })}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={{ xs: 1, sm: 2 }}
        sx={{ alignItems: { sm: "center" } }}
      >
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="subtitle2"
            component="h3"
            sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
          >
            Extintor {evaluation.extinguisherNumber || "-"}
            <Typography
              component="span"
              variant="body2"
              sx={{ color: "text.secondary", fontWeight: 400 }}
            >
              {" · "}
              {evaluation.location || "-"}
            </Typography>
          </Typography>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ mt: 0.75, flexWrap: "wrap", alignItems: "center" }}
          >
            <StatusChip
              size="small"
              tone={nonCompliant ? "error" : "success"}
              label={
                nonCompliant
                  ? `${nonCompliant} no ${nonCompliant === 1 ? "cumple" : "cumplen"}`
                  : "Sin novedades"
              }
            />
            {notApplicable > 0 && (
              <StatusChip
                size="small"
                label={`${notApplicable} no ${notApplicable === 1 ? "aplica" : "aplican"}`}
              />
            )}
            {nextRecharge && maintenance ? (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                Recarga {nextRecharge} · Mantenimiento {maintenance}
              </Typography>
            ) : (
              // Contraída sin fechas: que no se olvide antes de guardar.
              <StatusChip size="small" tone="warning" variant="outlined" label="Faltan fechas" />
            )}
          </Stack>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<EditOutlinedIcon />}
          aria-label={`Editar evaluación del extintor ${evaluation.extinguisherNumber}`}
          aria-expanded={false}
          data-dd-action-name="Editar evaluación"
          onClick={() => expandEvaluation(evaluation.uid)}
          sx={{ alignSelf: { xs: "stretch", sm: "center" }, flexShrink: 0 }}
        >
          Editar
        </Button>
      </Stack>
    </Paper>
  );
};

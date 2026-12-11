import { Box } from "@mui/material";
import { Divider } from "@mui/material";
import { Stack } from "@mui/material";
import { Typography } from "@mui/material";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";

import type { EvidenceRow } from "@interfaces";
import { stringToDateWithTime } from "@shared/utils";
import StatusChip, { EvidenceStatusChip } from "@shared/components/StatusChip";
import { DetailField, DetailFieldList } from "@shared/components/DetailSection";
import { riskLevelTone } from "@shared/constants/semanticTones";
import {
  getDeadline,
  getPriorityLabel,
  getPriorityRiskLevel,
} from "@routes/hallazgos/_constants/priorityOptions";
import type { EvidencePhotoKind } from "@routes/hallazgos/_constants/evidencePhotoAlt";
import EvidenceDeadline from "./EvidenceDeadline";

/** Zona › lugar, sin repetir cuando se llaman igual. */
export const evidencePlace = (evidence: Pick<EvidenceRow, "zone">) =>
  [evidence.zone.area?.name, evidence.zone.name]
    .filter((name, index, names) => name && names.indexOf(name) === index)
    .join(" › ");

/** "fecha · quién". Sin quién en hallazgos anteriores a que se registrara. */
export const dateWithWho = (date: string, who?: { name: string } | null) =>
  who?.name ? `${date} · ${who.name}` : date;

/** La etapa de la foto: cuándo y quién, y lo que se escribió con ella. */
const photoStage = (kind: EvidencePhotoKind, evidence: EvidenceRow) => {
  if (kind === "evidence")
    return {
      title: "Reportado",
      meta: dateWithWho(
        stringToDateWithTime(evidence.createdAt, evidence.manufacturingPlant?.timeZone),
        evidence.user,
      ),
      textLabel: "Lo que se observó",
      text: evidence.description || "Sin descripción.",
    };
  if (kind === "process")
    return {
      title: "En progreso",
      meta: evidence.startProcessDate
        ? dateWithWho(
            stringToDateWithTime(evidence.startProcessDate, evidence.manufacturingPlant?.timeZone),
            evidence.startedBy,
          )
        : undefined,
    };
  return {
    title: "Cerrado",
    meta: evidence.solutionDate
      ? dateWithWho(
          stringToDateWithTime(evidence.solutionDate, evidence.manufacturingPlant?.timeZone),
          evidence.closedBy,
        )
      : undefined,
    textLabel: "Cómo se resolvió",
    text: evidence.descriptionSolution || undefined,
  };
};

// Panel del visor de fotos en escritorio (el espacio a los lados de la foto
// quedaba negro): qué hallazgo es, la etapa de la foto que se ve (cuándo,
// quién y lo que escribió) y los datos para darle seguimiento, sin cerrar la
// foto para ir a buscarlos.
export default function EvidencePhotoDetails({
  evidence,
  kind,
}: {
  evidence: EvidenceRow;
  kind: EvidencePhotoKind;
}) {
  const stage = photoStage(kind, evidence);
  const priorityLabel = getPriorityLabel(evidence.priorityDays);
  const riskLevel = getPriorityRiskLevel(evidence.priorityDays);
  const deadline = getDeadline(evidence);
  const responsibles = evidence.responsibles.length ? evidence.responsibles : evidence.supervisors;

  return (
    <Stack spacing={2.5} data-photo-details>
      <Box>
        <Typography variant="overline" sx={{ color: "text.secondary", lineHeight: 1.5 }}>
          Hallazgo #{evidence.id} · {evidence.manufacturingPlant.name}
        </Typography>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
          {evidence.mainType.name}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {evidence.secondaryType.name}
        </Typography>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ mt: 1.5, alignItems: "center", flexWrap: "wrap" }}
        >
          <EvidenceStatusChip status={evidence.status} size="small" />
          {priorityLabel !== "Sin prioridad" && (
            <StatusChip
              label={`Prioridad: ${priorityLabel}`}
              tone={riskLevel ? riskLevelTone(riskLevel) : "default"}
              size="small"
              variant="outlined"
            />
          )}
        </Stack>
        <Stack
          direction="row"
          spacing={0.5}
          sx={{ mt: 1.5, alignItems: "flex-start", color: "text.secondary" }}
        >
          <PlaceOutlinedIcon fontSize="small" aria-hidden sx={{ mt: 0.25 }} />
          <Typography variant="body2">
            {evidencePlace(evidence)}
            {evidence.process?.name && ` · Proceso: ${evidence.process.name}`}
          </Typography>
        </Stack>
      </Box>

      <Divider />

      <Box component="section" aria-label="Esta foto">
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
          {stage.title}
        </Typography>
        {stage.meta && (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {stage.meta}
          </Typography>
        )}
        {stage.text && (
          <Box sx={{ mt: 1.5 }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {stage.textLabel}
            </Typography>
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {stage.text}
            </Typography>
          </Box>
        )}
      </Box>

      <Divider />

      <DetailFieldList>
        <DetailField label={responsibles.length === 1 ? "Responsable" : "Responsables"}>
          {responsibles.length
            ? responsibles.map((person) => (
                <Box component="span" key={person.id} sx={{ display: "block" }}>
                  {person.name}
                </Box>
              ))
            : "—"}
        </DetailField>
        <DetailField label="Reportado por">{evidence.user.name}</DetailField>
        {deadline && (
          <DetailField label="Plazo">
            <EvidenceDeadline deadline={deadline} />
          </DetailField>
        )}
      </DetailFieldList>
    </Stack>
  );
}

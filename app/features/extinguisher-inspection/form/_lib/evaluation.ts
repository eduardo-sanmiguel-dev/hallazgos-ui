import dayjs from "@shared/libs/dayjs";
import { EmergencyTeam, EvaluationValues, ExtinguisherType } from "@interfaces";

export type GroupedConceptKey =
  | "pressureManometer"
  | "valve"
  | "hose"
  | "cylinder"
  | "barrette"
  | "seal"
  | "cornet"
  | "access"
  | "support"
  | "signaling";

export type GroupedConceptStatus = EvaluationValues.NC | EvaluationValues.NA;

export interface EvaluationNoveltyRecord {
  conceptKey: GroupedConceptKey;
  status: GroupedConceptStatus;
}

export interface LocalEvaluation {
  // Llave estable en el formulario (React key, id del elemento, edición).
  // Antes la llave llevaba el índice: al agregar un extintor arriba cambiaba
  // la de todas las tarjetas y React las volvía a montar todas (RUM: bloqueos
  // de 3–5 s en inspecciones con 30–40 extintores).
  uid: string;
  // Ya estaba guardada en la inspección que se edita (?id=).
  saved: boolean;
  emergencyTeamId: number;
  location: string;
  extinguisherNumber: string;
  typeOfExtinguisher: ExtinguisherType;
  capacity: string;
  pressureManometer: EvaluationValues;
  valve: EvaluationValues;
  hose: EvaluationValues;
  cylinder: EvaluationValues;
  barrette: EvaluationValues;
  seal: EvaluationValues;
  cornet: EvaluationValues;
  access: EvaluationValues;
  support: EvaluationValues;
  signaling: EvaluationValues;
  // Conceptos con novedad (NC o NA); los demás se envían como C.
  noveltyRecords: EvaluationNoveltyRecord[];
  nextRechargeDate: string;
  maintenanceDate: string;
  observations: string;
}

export const groupedConceptFields: Array<{
  key: GroupedConceptKey;
  label: string;
}> = [
  { key: "pressureManometer", label: "Manómetro" },
  { key: "valve", label: "Válvula" },
  { key: "hose", label: "Manguera" },
  { key: "cylinder", label: "Cilindro" },
  { key: "barrette", label: "Pasador" },
  { key: "seal", label: "Sello" },
  { key: "cornet", label: "Corneta" },
  { key: "access", label: "Acceso" },
  { key: "support", label: "Soporte" },
  { key: "signaling", label: "Señalización" },
];

export const groupedStatusValues: GroupedConceptStatus[] = [
  EvaluationValues.NC,
  EvaluationValues.NA,
];

export const statusLegendMap: Record<EvaluationValues, string> = {
  [EvaluationValues.C]: "C: CUMPLE",
  [EvaluationValues.NC]: "NC: NO CUMPLE",
  [EvaluationValues.NA]: "NA: No Aplica",
};
export const groupedConceptLabelMap = groupedConceptFields.reduce(
  (acc, field) => {
    acc[field.key] = field.label;
    return acc;
  },
  {} as Record<GroupedConceptKey, string>,
);

export const DUPLICATE_EVALUATION_TOAST_ID = "duplicate-evaluation";

export const getDefaultEvaluationFromEmergencyTeam = (
  emergencyTeam: EmergencyTeam,
): LocalEvaluation => ({
  uid: `team-${emergencyTeam.id}`,
  saved: false,
  emergencyTeamId: emergencyTeam.id,
  location: emergencyTeam.location,
  extinguisherNumber: emergencyTeam.extinguisherNumber.toString(),
  typeOfExtinguisher: emergencyTeam.typeOfExtinguisher,
  capacity: emergencyTeam.capacity.toString(),
  pressureManometer: EvaluationValues.C,
  valve: EvaluationValues.C,
  hose: EvaluationValues.C,
  cylinder: EvaluationValues.C,
  barrette: EvaluationValues.C,
  seal: EvaluationValues.C,
  cornet: EvaluationValues.C,
  access: EvaluationValues.C,
  support: EvaluationValues.C,
  signaling: EvaluationValues.C,
  noveltyRecords: [],
  nextRechargeDate: "",
  maintenanceDate: "",
  observations: "",
});

// Límite del API para las observaciones de cada evaluación.
export const OBSERVATIONS_MAX_LENGTH = 500;

/** id del elemento de la evaluación en la página (para llevarla a la vista). */
export const evaluationElementId = (uid: string) => `evaluacion-${uid}`;

/** Conceptos que no cumplen y que no aplican de una evaluación. */
export const noveltyCounts = (evaluation: Pick<LocalEvaluation, "noveltyRecords">) => {
  const nonCompliant = evaluation.noveltyRecords.filter(
    ({ status }) => status === EvaluationValues.NC,
  ).length;
  return { nonCompliant, notApplicable: evaluation.noveltyRecords.length - nonCompliant };
};

/** "YYYY-MM-DD" → "DD/MM/YYYY"; vacío → null (falta elegirla). */
export const formatEvaluationDate = (value: string) =>
  value ? dayjs(value).format("DD/MM/YYYY") : null;

/**
 * Número del equipo de emergencia en el QR: el QR impreso puede traer solo el
 * número o una URL que lo contiene. null si no trae ninguno.
 */
export const parseQrToEmergencyTeamId = (rawValue: string) => {
  const match = rawValue.trim().match(/\d+/);
  return match ? Number(match[0]) : null;
};

// Etiquetas de los campos de una evaluación, como se ven en la tarjeta.
const evaluationFieldLabels: Record<string, string> = {
  location: "Ubicación",
  extinguisherNumber: "N. Extintor",
  typeOfExtinguisher: "Tipo",
  capacity: "Capacidad",
  observations: "Observaciones generales",
  nextRechargeDate: "Próxima recarga",
  maintenanceDate: "Mantenimiento",
  ...groupedConceptLabelMap,
};

const EVALUATION_PATH = /^evaluations\.(\d+)\.(\w+)$/;

/**
 * Ruta de un error del API → campo del formulario (useFieldErrors). Los de
 * cada evaluación (`evaluations.0.capacity`) se muestran en su tarjeta con
 * evaluationApiErrors, así que aquí quedan fuera (null).
 */
export const inspectionApiField = (path: string) => {
  const match = path.match(EVALUATION_PATH);
  if (!match) return path === "evaluations" ? "evaluations" : path;
  return null;
};

/**
 * Errores del API por evaluación (índice en el formulario), con la etiqueta
 * del campo: "Capacidad: debe ser 1 o mayor.". El orden de las evaluaciones
 * del envío es el del formulario.
 */
export const evaluationApiErrors = (fieldErrors: Record<string, string>) => {
  const byEvaluation: Record<number, string[]> = {};
  for (const [path, message] of Object.entries(fieldErrors)) {
    const match = path.match(EVALUATION_PATH);
    if (!match) continue;
    const label = evaluationFieldLabels[match[2]] ?? match[2];
    const text = message.charAt(0).toLowerCase() + message.slice(1);
    (byEvaluation[Number(match[1])] ??= []).push(`${label}: ${text}`);
  }
  return byEvaluation;
};

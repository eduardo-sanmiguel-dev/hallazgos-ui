import { STATUS_CLOSED } from "@shared/constants";
import { STATUS_CANCELLED } from "@shared/constants/semanticTones";
import { stringToDateWithTime, updatedDateLabel } from "@shared/utils/dates";

type DateValue = string | Date | null | undefined;

export interface EvidenceDateLine {
  key: "created" | "updated" | "closed" | "cancelled";
  label: string;
  value: string;
}

/**
 * Fechas de un hallazgo para la columna "Fechas", en orden cronológico y con
 * su nombre completo (antes "FR / FA / FC" con una leyenda en el encabezado).
 *
 * - "Registrado" siempre.
 * - "Actualizado" solo si se ve distinta de las demás (al cerrar o cancelar
 *   la API la iguala a ese momento y repetirla no dice nada) y si es
 *   posible: después del registro y no antes del cierre.
 * - "Cerrado" con la fecha de cierre; "Cancelado" con la última
 *   actualización (cancelar no tiene columna propia). Abierto: nada que
 *   rellenar con "-", el estatus ya lo dice.
 */
export const evidenceDateLines = (row: {
  status: string;
  createdAt: DateValue;
  updatedAt?: DateValue;
  solutionDate?: DateValue;
  manufacturingPlant?: { timeZone?: string } | null;
}): EvidenceDateLine[] => {
  if (!row.createdAt) return [];
  // En la hora de la planta del hallazgo, desde donde se consulte.
  const timeZone = row.manufacturingPlant?.timeZone;
  const created = stringToDateWithTime(row.createdAt, timeZone);
  const lines: EvidenceDateLine[] = [{ key: "created", label: "Registrado", value: created }];

  let end: EvidenceDateLine | null = null;
  if (row.status === STATUS_CLOSED && row.solutionDate) {
    end = {
      key: "closed",
      label: "Cerrado",
      value: stringToDateWithTime(row.solutionDate, timeZone),
    };
  } else if (row.status === STATUS_CANCELLED && row.updatedAt) {
    end = {
      key: "cancelled",
      label: "Cancelado",
      value: stringToDateWithTime(row.updatedAt, timeZone),
    };
  }

  // Una actualización antes del registro o del cierre no puede ser: es un
  // dato histórico mal guardado y mostrarla confunde.
  const time = (value: DateValue) => (value ? new Date(value).getTime() : NaN);
  const endTime = end?.key === "closed" ? time(row.solutionDate) : NaN;
  const plausible = time(row.updatedAt) > time(row.createdAt) && !(time(row.updatedAt) < endTime);
  const updated = plausible ? updatedDateLabel(row.createdAt, row.updatedAt, timeZone) : null;
  if (updated && updated !== end?.value) {
    lines.push({ key: "updated", label: "Actualizado", value: updated });
  }
  if (end) lines.push(end);
  return lines;
};

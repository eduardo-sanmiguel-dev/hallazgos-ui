import dayjs from "@shared/libs/dayjs";
import "dayjs/locale/es";

/**
 * La fecha en `timeZone` (zona IANA de la planta, p. ej. "America/Bogota");
 * sin zona, o con una que el navegador no conoce, en la del navegador.
 */
const inZone = (date: string | Date, timeZone?: string | null) => {
  const value = dayjs(date);
  if (!timeZone || !value.isValid()) return value;
  try {
    return value.tz(timeZone);
  } catch {
    return value;
  }
};

// Format 05/01/2024 3:07 pm. Con la zona de la planta, la hora de la planta.
export const stringToDateWithTime = (date: string | Date, timeZone?: string | null) =>
  inZone(date, timeZone).format("DD/MM/YYYY h:mm a");

/**
 * Última actualización para mostrar, o null si se ve igual que la creación
 * (mismo minuto): el registro no se ha editado y repetirla no aporta nada.
 * Se compara lo que se muestra y no el instante exacto, porque al crear un
 * registro ambas fechas pueden diferir por milisegundos.
 */
export const updatedDateLabel = (
  createdAt: string | Date,
  updatedAt: string | Date | null | undefined,
  timeZone?: string | null,
): string | null => {
  if (!updatedAt) return null;
  const updated = stringToDateWithTime(updatedAt, timeZone);
  return updated === stringToDateWithTime(createdAt, timeZone) ? null : updated;
};

// 05 enero 2024 (en español: sin locale, dayjs escribía el mes en inglés).
export const stringToDate = (date: string | Date) =>
  dayjs(date).locale("es").format("DD MMMM YYYY");

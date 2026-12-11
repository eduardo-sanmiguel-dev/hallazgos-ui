import dayjs, { type Dayjs } from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

// Permite dayjs(valor, "YYYY-MM-DD HH:mm"[, estricto]) como hacía moment.
dayjs.extend(customParseFormat);
// dayjs(valor).tz("America/Bogota"): fechas en la zona de la planta.
dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * ISO o null si la fecha es inválida. moment devolvía null en ese caso y
 * dayjs lanza un error; se conserva el comportamiento anterior, incluido el
 * tipo (moment lo declaraba string).
 */
export const toISOStringOrNull = (date: Dayjs) =>
  (date.isValid() ? date.toISOString() : null) as string;

export default dayjs;

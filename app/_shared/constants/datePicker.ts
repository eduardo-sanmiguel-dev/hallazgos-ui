import type { DateView } from "@mui/x-date-pickers/models";

/**
 * Calendario que empieza por el año: año → mes → día, y se cierra al elegir
 * el día (sin "OK" en celular). Para fechas lejanas de hoy (recargas a 1–2
 * años, nacimiento, admisión).
 *
 * Antes se abría en el mes actual: tras elegir el año volvía al mismo mes y
 * había que tocar "Mes anterior/siguiente" varias veces (RUM lo registraba
 * como rage click: ~8–9 toques por fecha en la inspección de extintores).
 */
export const YEAR_FIRST_DATE_PICKER = {
  openTo: "year",
  views: ["year", "month", "day"],
  closeOnSelect: true,
} as const satisfies {
  openTo: DateView;
  views: readonly DateView[];
  closeOnSelect: boolean;
};

/**
 * Rangos de filtros y descargas: se abre en los 12 meses del año (mes → día)
 * y el año se cambia tocando el encabezado. Una fecha reciente queda a dos
 * toques y una de años atrás a tres.
 *
 * Antes se abría en los días del mes: en RUM se vio a alguien tocar "Mes
 * anterior" 9 veces seguidas (rage click) antes de descubrir los años para
 * llegar a 2022.
 */
export const MONTH_FIRST_DATE_PICKER = {
  ...YEAR_FIRST_DATE_PICKER,
  openTo: "month",
} as const satisfies {
  openTo: DateView;
  views: readonly DateView[];
  closeOnSelect: boolean;
};

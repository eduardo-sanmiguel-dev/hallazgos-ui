/**
 * Zonas horarias para una planta: cada planta tiene la suya (plantas del
 * mismo país pueden estar en zonas distintas) y las fechas de sus registros
 * se muestran en ella. Valores IANA, como los valida la API.
 */
export const DEFAULT_PLANT_TIME_ZONE = "America/Mexico_City";

export const PLANT_TIME_ZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "America/Mexico_City", label: "México · Centro (CDMX, Edomex, Jalisco, Nuevo León)" },
  { value: "America/Cancun", label: "México · Sureste (Quintana Roo)" },
  { value: "America/Mazatlan", label: "México · Pacífico (Sinaloa, Nayarit, BCS)" },
  { value: "America/Chihuahua", label: "México · Chihuahua" },
  { value: "America/Hermosillo", label: "México · Sonora" },
  { value: "America/Tijuana", label: "México · Noroeste (Baja California)" },
  { value: "America/Bogota", label: "Colombia" },
];

/** Desfase actual de la zona: "UTC-06:00". */
export const utcOffsetLabel = (timeZone: string, at = new Date()) => {
  try {
    const name = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    })
      .formatToParts(at)
      .find(({ type }) => type === "timeZoneName")?.value;
    return name === "GMT" ? "UTC+00:00" : (name?.replace("GMT", "UTC") ?? "");
  } catch {
    return "";
  }
};

/**
 * Opciones del selector: las conocidas y, si la planta tiene otra (dada de
 * alta por la API), también esa, para no perderla al editar.
 */
export const plantTimeZoneOptions = (current?: string) => {
  const known = PLANT_TIME_ZONES.some(({ value }) => value === current);
  return [
    ...PLANT_TIME_ZONES,
    ...(current && !known ? [{ value: current, label: current }] : []),
  ].map((option) => ({
    ...option,
    label: `${option.label} (${utcOffsetLabel(option.value)})`,
  }));
};

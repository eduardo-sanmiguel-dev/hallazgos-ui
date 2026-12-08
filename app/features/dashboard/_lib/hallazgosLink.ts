/** Filtros del dashboard que entiende la lista de hallazgos (`/hallazgos`). */
export interface HallazgosLinkFilters {
  manufacturingPlantId: string;
  startDate: string;
  endDate: string;
  mainTypeIds: (string | number)[];
  areaIds: (string | number)[];
  responsibleIds: (string | number)[];
  states: string[];
}

/**
 * Enlace a la lista de hallazgos con los filtros del dashboard. `override`
 * reemplaza un filtro por el punto de la gráfica en que se hizo clic (p. ej.
 * la zona "Almacén" dentro de las zonas elegidas): la lista muestra
 * exactamente los hallazgos que cuenta ese punto.
 */
export const hallazgosHref = (
  filters: HallazgosLinkFilters,
  override: Partial<
    Pick<HallazgosLinkFilters, "mainTypeIds" | "areaIds" | "responsibleIds" | "states">
  > = {},
) => {
  const merged = { ...filters, ...override };
  const params = new URLSearchParams();
  const setText = (key: string, value: string) => value && params.set(key, value);
  const setList = (key: string, values: (string | number)[]) =>
    values.length > 0 && params.set(key, values.join(","));

  setText("manufacturingPlantId", merged.manufacturingPlantId);
  setText("startDate", merged.startDate);
  setText("endDate", merged.endDate);
  setList("mainTypeIds", merged.mainTypeIds);
  setList("areaIds", merged.areaIds);
  setList("responsibleIds", merged.responsibleIds);
  setList("states", merged.states);

  const query = params.toString();
  return query ? `/hallazgos?${query}` : "/hallazgos";
};

/** Ayuda del tooltip en los puntos que abren la lista al hacer clic. */
export const DRILL_DOWN_HINT = "Clic para ver estos hallazgos";

/** Fragmento del tooltip (`{point.hint}`): vacío si el punto no abre nada. */
export const drillDownHint = (enabled: boolean) =>
  enabled ? `<br/><span style="font-size: 0.85em">${DRILL_DOWN_HINT}</span>` : "";

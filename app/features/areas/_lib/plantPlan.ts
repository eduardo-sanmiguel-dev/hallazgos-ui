// Plano de la planta (formulario de zonas y mapa de calor del dashboard).
//
// Las coordenadas de las zonas se guardan en píxeles del PNG original
// (12396×17542). El archivo que se sirve es un WebP reducido (~2473×3500) con
// la misma proporción (evita decodificar ~758 MB RGBA en móviles de planta),
// así que los cálculos usan este tamaño y no el del archivo: los puntos ya
// guardados caen en el mismo lugar.
export interface PlantPlan {
  src: string;
  width: number;
  height: number;
}

export const PLANT_PLAN: PlantPlan = {
  src: "/images/planos.webp",
  width: 12396,
  height: 17542,
};

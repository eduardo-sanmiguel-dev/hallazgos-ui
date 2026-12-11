export interface ManufacturingPlant {
  id: number;
  name: string;
  link: string;
  lat: number;
  lng: number;
  isActive: boolean;
  country: {
    id: number;
    name: string;
  };
  /**
   * Zona horaria IANA de la planta ("America/Bogota"). Las fechas de sus
   * registros se muestran en esta zona; plantas del mismo país pueden tener
   * zonas distintas. Opcional: APIs anteriores no la mandan.
   */
  timeZone?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Labour illusion al guardar con foto: mientras sube se ve el porcentaje; al
// llegar al 100 % la API todavía guarda el registro (y deja los avisos por
// correo). Antes se quedaba "Subiendo foto… 100%" y parecía atorado: ahora dice
// lo que está pasando, con la barra en espera sin medida.

export const DEFAULT_SAVING_LABEL = "Guardando…";

export interface UploadStatus {
  label: string;
  /** 0-100 mientras sube; `null` cuando ya subió y espera a la API. */
  percent: number | null;
}

export const uploadStatus = (
  progress: number,
  savingLabel: string = DEFAULT_SAVING_LABEL,
): UploadStatus =>
  progress >= 100
    ? { label: savingLabel, percent: null }
    : { label: `Subiendo foto… ${Math.round(progress)}%`, percent: progress };

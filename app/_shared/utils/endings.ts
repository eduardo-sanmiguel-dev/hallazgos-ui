import { toast } from "sonner";

// Peak-end rule: la gente recuerda un flujo por su momento más intenso y por
// cómo termina. Antes los finales decían "¡Correcto! · Hallazgo creado
// correctamente": no decían cuál ni qué pasaba después, y cada pantalla
// usaba otro formato y otra duración. Ahora el título dice qué se guardó (con
// su número) y la línea de abajo, qué sigue.

export interface Ending {
  title: string;
  detail?: string;
}

/** Lo que dura a la vista el aviso de final (el mismo en todos los flujos). */
export const ENDING_DURATION_MS = 7000;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Muestra el final; con `id` reemplaza uno ya visible (p. ej. al llegar un dato). */
export const showEnding = ({ title, detail }: Ending, id?: string | number) =>
  toast.success(title, { id, description: detail, duration: ENDING_DURATION_MS });

/** Un reintento que el API ya había procesado: no se guardó dos veces. */
const alreadySaved = (what: string): Ending => ({
  title: `${what} ya estaba registrado`,
  detail: "No se guardó dos veces.",
});

export const endings = {
  evidenceCreated: (id: number, plantName?: string, replayed = false): Ending =>
    replayed
      ? alreadySaved(`Hallazgo #${id}`)
      : {
          title: `Hallazgo #${id} registrado`,
          detail: `Los responsables de ${plantName || "la planta"} recibirán un correo.`,
        },

  evidenceStarted: (id: number, replayed = false): Ending =>
    replayed
      ? alreadySaved(`Hallazgo #${id}`)
      : {
          title: `Hallazgo #${id} en progreso`,
          detail: "Ciérralo con su solución cuando quede atendido.",
        },

  evidenceClosed: (id: number, replayed = false): Ending =>
    replayed
      ? alreadySaved(`Hallazgo #${id}`)
      : { title: `Hallazgo #${id} cerrado`, detail: "Quedó registrado con su solución." },

  /** Cancelar no borra (antes decía "eliminado"): sigue en la lista. */
  evidenceCancelled: (id: number): Ending => ({
    title: `Hallazgo #${id} cancelado`,
    detail: "Sigue en la lista con estatus Cancelado.",
  }),

  /** Lo que le queda a quien cerró uno de los suyos (el mejor momento si es 0). */
  openAfterClose: (open: number) =>
    open === 0
      ? "Ya no tienes hallazgos abiertos a tu cargo."
      : `Te ${open === 1 ? "queda" : "quedan"} ${count(open, "hallazgo abierto", "hallazgos abiertos")} a tu cargo.`,

  walkRegistered: (
    id: number,
    { compliant, nonCompliant }: { compliant: number; nonCompliant: number },
    replayed = false,
  ): Ending =>
    replayed
      ? alreadySaved(`Recorrido #${id}`)
      : {
          title: `Recorrido #${id} registrado`,
          detail: `${count(compliant + nonCompliant, "concepto", "conceptos")}: ${compliant} C · ${nonCompliant} NC.`,
        },

  icsCreated: (id: number, replayed = false): Ending =>
    replayed
      ? alreadySaved(`ICS #${id}`)
      : { title: `ICS #${id} registrado`, detail: "Ya aparece en la lista de ICS." },

  inspectionSaved: (id: number, evaluated: number, created: boolean): Ending => ({
    title: `Inspección #${id} ${created ? "registrada" : "actualizada"}`,
    detail: `${count(evaluated, "equipo evaluado", "equipos evaluados")}${created ? "" : " en total"}.`,
  }),

  eppDelivered: (items: number, pieces: number): Ending => ({
    title: "Entrega de EPP registrada",
    detail: `${count(items, "equipo", "equipos")}, ${count(pieces, "pieza", "piezas")} en total.`,
  }),
};

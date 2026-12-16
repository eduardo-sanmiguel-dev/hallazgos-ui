import type { LocalEvaluation } from "./evaluation";

export interface InspectionFormState {
  manufacturingPlantId: string;
  evaluations: LocalEvaluation[];
}

/**
 * Clave del borrador local en IndexedDB.
 * En edición (`idCurrent > 0`) espera a que la inspección exista y haya
 * cargado del API (`isEditReady`) para no leer ni pisar el borrador antes
 * de tener las evaluaciones ya registradas.
 */
export const inspectionDraftForm = (idCurrent: number, isEditReady: boolean): string | null => {
  if (idCurrent > 0) return isEditReady ? `extinguisher-inspection:edit:${idCurrent}` : null;
  return "extinguisher-inspection:new";
};

/**
 * Contenido que se guarda en el borrador: en alta va todo el formulario;
 * en edición solo las evaluaciones nuevas (`!saved`) para no guardar una
 * copia vieja de lo que ya vive en el API.
 */
export const buildInspectionDraftFields = (
  form: InspectionFormState,
  idCurrent: number,
): InspectionFormState =>
  idCurrent > 0
    ? {
        manufacturingPlantId: form.manufacturingPlantId,
        evaluations: form.evaluations.filter((evaluation) => !evaluation.saved),
      }
    : form;

const isDuplicateEvaluation = (candidate: LocalEvaluation, existing: LocalEvaluation) => {
  const candidateNumber = candidate.extinguisherNumber.trim();
  const existingNumber = existing.extinguisherNumber.trim();
  if (candidateNumber && existingNumber && candidateNumber === existingNumber) return true;
  // Las registradas antes traen el id de la evaluación, no el del equipo:
  // solo se compara emergencyTeamId contra otras evaluaciones nuevas.
  if (
    !existing.saved &&
    candidate.emergencyTeamId > 0 &&
    existing.emergencyTeamId === candidate.emergencyTeamId
  ) {
    return true;
  }
  return candidate.uid === existing.uid;
};

/**
 * Evaluaciones nuevas de un borrador que todavía no están en `existing`
 * (ni guardadas en el API ni escaneadas ya en pantalla), sin duplicarse
 * entre sí.
 */
export const pendingDraftEvaluations = (
  draftEvaluations: LocalEvaluation[],
  existingEvaluations: LocalEvaluation[],
): LocalEvaluation[] => {
  const accepted: LocalEvaluation[] = [];
  for (const evaluation of draftEvaluations) {
    if (evaluation.saved) continue;
    const duplicateOfExisting = existingEvaluations.some((existing) =>
      isDuplicateEvaluation(evaluation, existing),
    );
    if (duplicateOfExisting) continue;
    const duplicateInDraft = accepted.some((other) => isDuplicateEvaluation(evaluation, other));
    if (duplicateInDraft) continue;
    accepted.push({ ...evaluation, saved: false });
  }
  return accepted;
};

/**
 * ¿El contenido tiene trabajo pendiente que valga guardar u ofrecer?
 * En alta: cualquier evaluación capturada. En edición: solo evaluaciones
 * nuevas que no estén ya registradas en el API.
 */
export const hasInspectionDraftContent = (
  fields: InspectionFormState,
  idCurrent: number,
  savedEvaluations: LocalEvaluation[],
): boolean =>
  idCurrent > 0
    ? pendingDraftEvaluations(fields.evaluations, savedEvaluations).length > 0
    : fields.evaluations.length > 0;

/**
 * Aplica un borrador recuperado sobre el estado actual del formulario.
 * En alta sustituye el formulario completo. En edición antepone solo las
 * evaluaciones nuevas que no estén ya presentes (conservando la planta y las
 * evaluaciones guardadas que trajo el API).
 */
export const mergeRestoredInspectionDraft = (
  current: InspectionFormState,
  restored: InspectionFormState,
  idCurrent: number,
): InspectionFormState => {
  if (idCurrent <= 0) return restored;
  const pending = pendingDraftEvaluations(restored.evaluations, current.evaluations);
  return {
    manufacturingPlantId: current.manufacturingPlantId || restored.manufacturingPlantId,
    evaluations: [...pending, ...current.evaluations],
  };
};

/**
 * Limpia el formulario al descartar un borrador en solo lectura: en edición
 * conserva la planta y las evaluaciones ya guardadas en el API.
 */
export const discardLockedInspectionForm = (
  current: InspectionFormState,
  idCurrent: number,
): InspectionFormState =>
  idCurrent > 0
    ? {
        ...current,
        evaluations: current.evaluations.filter((evaluation) => evaluation.saved),
      }
    : { manufacturingPlantId: "", evaluations: [] };

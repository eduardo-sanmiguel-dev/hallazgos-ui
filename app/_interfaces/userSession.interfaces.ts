import { ManufacturingPlant } from "./manufacturing-plants.interfaces";
import { Zone } from "./zones.interfaces";

/**
 * Permisos especiales del usuario sobre hallazgos, calculados por el API
 * (GET /users/get-information-current-user). El API ya no envía las listas
 * de correos; valida cada acción por su cuenta.
 */
export interface EvidencePermissions {
  /** Actúa como supervisor en cualquier hallazgo (iniciar, cerrar, reasignar). */
  supervisorOverride: boolean;
  /** Puede cancelar hallazgos. */
  cancelEvidence: boolean;
}

export interface UserSession {
  id: number;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  manufacturingPlants: ManufacturingPlant[];
  zones: Zone[];
  manufacturingPlantsCurrent: number[];
  evidencePermissions: EvidencePermissions;
  /** Si puede usar Gemba Walk; undefined con un API anterior. */
  isGembaWalkObserver?: boolean;
  /**
   * Si puede usar EPP e inspección de extintores (administrador o correo
   * autorizado), calculado por el API.
   */
  eppAccess?: boolean;
  /** Cuenta que solo consulta HDS (navegación), calculado por el API. */
  hdsOnly?: boolean;
  /** Dashboard sin tipos inseguros para esta cuenta, calculado por el API. */
  restrictedDashboard?: boolean;
}

import axiosWrapper, { idempotencyHeaders } from "./axiosWrapper";
import { Ciael } from "@interfaces";
import { sortQueryParams, type SortQuery } from "@shared/utils/tableSort";

const api = axiosWrapper({
  baseURL: "/ciaels",
});

interface Payload {
  managerId?: string | undefined;
  accidentPositionId: string;
  zoneId: string;
  bodyPartId: string;
  atAgentId: string;
  typeOfInjuryId: string;
  atMechanismId: string;
  workingDayId: string;
  timeWorked: string;
  usualWork: boolean;
  typeOfLinkId: string;
  isDeath: boolean;
  machineId: string;
  isInside: boolean;
  associatedTaskId: string;
  areaLeaderId: string;
  riskFactorId: string;
  natureOfEventsId: string;
  daysOfDisability?: string | undefined;
  manufacturingPlantId: string;
  typeOfEventId: string;
  description: string;
  employeeId: string;
  eventDate: string;
  cieDiagnosisId: string;
}

// startDate / endDate: YYYY-MM-DD, rango inclusivo sobre la fecha del evento.
const findAllPaginated = async (
  filters: {
    manufacturingPlantId?: string;
    typeOfEventId?: string;
    zoneId?: string;
    employee?: string;
    startDate?: string;
    endDate?: string;
    page: number;
    limit: number;
  } & SortQuery,
  signal?: AbortSignal,
) => {
  const { data } = await api.get<{ data: Ciael[]; count: number }>("", {
    params: {
      page: filters.page,
      limit: filters.limit,
      ...sortQueryParams(filters),
      ...(filters.manufacturingPlantId && {
        manufacturingPlantId: filters.manufacturingPlantId,
      }),
      ...(filters.typeOfEventId && { typeOfEventId: filters.typeOfEventId }),
      ...(filters.zoneId && { zoneId: filters.zoneId }),
      ...(filters.employee && { employee: filters.employee }),
      ...(filters.startDate && { startDate: filters.startDate }),
      ...(filters.endDate && { endDate: filters.endDate }),
    },
    signal,
  });
  return data;
};

const create = async (payload: Payload, options?: { idempotencyKey?: string }) => {
  const { data } = await api.post<Ciael>("", payload, {
    headers: idempotencyHeaders(options?.idempotencyKey),
  });
  return data;
};

const downloadExcel = async () => {
  const { data } = await api.get(`/download/excel`, {
    responseType: "blob",
  });

  const url = window.URL.createObjectURL(new Blob([data]));

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", "CIAEL.xlsx");
  document.body.appendChild(link);
  link.click();

  link.remove();
  window.URL.revokeObjectURL(url);

  return "ok";
};

export const CiaelsService = {
  findAllPaginated,
  create,
  downloadExcel,
};

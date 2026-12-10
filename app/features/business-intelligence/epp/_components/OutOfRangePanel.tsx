import { useState } from "react";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { Box, Grid, Paper, Skeleton } from "@mui/material";

import type { BiEppOutOfRange } from "@interfaces";
import { DashboardService } from "@services";

import OutOfRangeByEquipmentChart from "../charts/OutOfRangeByEquipmentChart";
import type { EmployeeRanking } from "../_lib/outOfRange";
import { canCrossfade, sharedElementTransition } from "@shared/utils/crossfade";
import {
  employeeDialogElements,
  employeeItemElements,
  findEmployeeItem,
  growsIntoDialog,
} from "../_lib/sharedEmployee";
import EmployeeOutOfRangeDialog from "./EmployeeOutOfRangeDialog";
import OutOfRangeRanking from "./OutOfRangeRanking";

interface Props {
  manufacturingPlantId: string;
  startDate: string;
  endDate: string;
}

// Pestaña "Fuera de rango": qué equipos se entregan antes de tiempo, a quién
// y, por persona, qué equipos pide. El equipo elegido en la gráfica filtra el
// ranking (y viceversa con el selector del ranking).
export default function OutOfRangePanel({ manufacturingPlantId, startDate, endDate }: Props) {
  const [chosenEquipmentId, setSelectedEquipmentId] = useState<number | null>(null);
  const [employee, setEmployee] = useState<EmployeeRanking | null>(null);
  // El detalle abierto vino de su fila o tarjeta con shared element: abre y
  // cierra sin el fundido y, al cerrar, vuelve a ella.
  const [sharedDetails, setSharedDetails] = useState(false);

  const openEmployee = (next: EmployeeRanking, origin: HTMLElement) => {
    const item = origin.closest<HTMLElement>("[data-employee-id]");
    if (!item || !canCrossfade()) {
      setSharedDetails(false);
      setEmployee(next);
      return;
    }
    sharedElementTransition({
      from: employeeItemElements(item),
      update: () => {
        setSharedDetails(true);
        setEmployee(next);
      },
      to: () => employeeDialogElements(growsIntoDialog(item)),
    });
  };

  const closeEmployee = () => {
    const id = employee?.employeeId;
    if (!sharedDetails || id === undefined) {
      setEmployee(null);
      return;
    }
    const grows = growsIntoDialog(findEmployeeItem(id));
    sharedElementTransition({
      from: employeeDialogElements(grows),
      update: () => setEmployee(null),
      to: () => employeeItemElements(findEmployeeItem(id)),
    });
  };

  // Al cambiar planta o periodo se conserva lo anterior hasta tener lo nuevo.
  const query = useQuery({
    queryKey: [
      "business-intelligence",
      "epp-out-of-range",
      { manufacturingPlantId, startDate, endDate },
    ],
    queryFn: () =>
      DashboardService.findBusinessIntelligenceEppOutOfRange({
        manufacturingPlantId,
        startDate,
        endDate,
      }),
    enabled: !!manufacturingPlantId,
    placeholderData: keepPreviousData,
  });
  const data: BiEppOutOfRange | null = query.data ?? null;
  const isLoading = query.isFetching;
  // El equipo elegido puede no existir en otro periodo o planta.
  const selectedEquipmentId = data?.byEquipment.some((row) => row.equipmentId === chosenEquipmentId)
    ? chosenEquipmentId
    : null;

  if (!data) {
    return (
      <Grid container spacing={2}>
        {[320, 360].map((height) => (
          <Grid key={height} size={{ xs: 12 }}>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Skeleton variant="text" width="45%" />
              <Skeleton variant="rounded" height={height} sx={{ mt: 1 }} />
            </Paper>
          </Grid>
        ))}
      </Grid>
    );
  }

  return (
    <Box
      sx={{
        opacity: isLoading ? 0.55 : 1,
        transition: "opacity 0.2s ease",
      }}
      aria-busy={isLoading}
    >
      <Grid container spacing={2}>
        <Grid size={{ xs: 12 }}>
          <OutOfRangeByEquipmentChart
            rows={data.byEquipment}
            selectedEquipmentId={selectedEquipmentId}
            onSelect={setSelectedEquipmentId}
          />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <OutOfRangeRanking
            rows={data.byEmployeeEquipment}
            equipments={data.byEquipment}
            selectedEquipmentId={selectedEquipmentId}
            onSelectEquipment={setSelectedEquipmentId}
            onOpenEmployee={openEmployee}
          />
        </Grid>
      </Grid>

      <EmployeeOutOfRangeDialog
        employee={employee}
        manufacturingPlantId={manufacturingPlantId}
        startDate={startDate}
        endDate={endDate}
        onClose={closeEmployee}
        sharedTransition={sharedDetails}
      />
    </Box>
  );
}

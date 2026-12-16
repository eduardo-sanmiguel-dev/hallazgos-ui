import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";

import { Grid } from "@mui/material";
import { TextField } from "@mui/material";
import { Button } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import { toast } from "sonner";

import { usePaginatedList, useRestoredPlantId, useTableSort } from "@hooks";
import BoneSkeleton from "@shared/components/BoneSkeleton";
import PageHeader from "@shared/components/PageHeader";
import RefreshButton from "@shared/components/RefreshButton";
import FilterBar, { compactFilters, optionLabel } from "@shared/components/FilterBar";
import ClearFiltersButton from "@shared/components/ClearFiltersButton";
import { useConfirmDialog } from "@shared/components/ConfirmDialog";
import { DeleteAction, EditAction, RowActions } from "@shared/components/RowActions";
import type { ResponsiveColumn } from "@shared/components/ResponsiveTable";
import CatalogTable from "@shared/components/CatalogTable";
import { Equipment } from "@interfaces";
import {
  stringToDateWithTime,
  updatedDateLabel,
  type SortOption,
  type SortState,
} from "@shared/utils";
import { useUserSessionStore } from "@store";
import { EquipmentsService } from "@services";
import listBones from "./equipments-list.bones.json";

export interface IFiltersTopics {
  manufacturingPlantId?: number;
  name?: string;
}

// Tabla en tablet y escritorio; tarjetas en celular (ResponsiveTable).
const columns: ResponsiveColumn<Equipment>[] = [
  {
    id: "id",
    sortKey: "id",
    header: "ID",
    cell: (row) => row.id,
    rowHeader: true,
    card: "hidden",
  },
  { id: "name", sortKey: "name", header: "Nombre", cell: (row) => row.name, card: "title" },
  {
    id: "manufacturingPlantCard",
    header: "Planta",
    cell: (row) => row.manufacturingPlant.name,
    card: "subtitle",
    hideInTable: true,
  },
  {
    id: "deliveryFrequency",
    sortKey: "deliveryFrequency",
    header: "Frecuencia de entrega (días)",
    cell: (row) => row.deliveryFrequency,
  },
  {
    id: "price",
    header: "Precio",
    cell: (row) => (row.costHistory.length ? `$ ${row.costHistory[0].price}` : ""),
  },
  {
    id: "manufacturingPlant",
    sortKey: "manufacturingPlant",
    header: "Planta",
    cell: (row) => row.manufacturingPlant.name,
    card: "hidden",
  },
  {
    id: "createdAt",
    sortKey: "createdAt",
    header: "Fecha de creación",
    cell: (row) => stringToDateWithTime(row.createdAt),
    card: "hidden",
  },
  {
    id: "createdBy",
    sortKey: "createdBy",
    header: "Creado por",
    cell: (row) => row.createdBy.name,
    card: "hidden",
  },
  {
    id: "updatedAt",
    sortKey: "updatedAt",
    header: "Fecha de actualización",
    cell: (row) => updatedDateLabel(row.createdAt, row.updatedAt) ?? "-",
  },
  {
    id: "updatedBy",
    sortKey: "updatedBy",
    header: "Actualizado por",
    cell: (row) => row.updatedBy?.name,
    card: "hidden",
  },
];

/** Columnas que la API puede ordenar (misma lista blanca que el backend). */
const EQUIPMENT_SORT_OPTIONS: SortOption[] = [
  { key: "name", label: "Nombre", kind: "text" },
  { key: "id", label: "ID", kind: "number" },
  { key: "deliveryFrequency", label: "Frecuencia de entrega (días)", kind: "number" },
  { key: "manufacturingPlant", label: "Planta", kind: "text" },
  { key: "createdAt", label: "Fecha de creación", kind: "date" },
  { key: "createdBy", label: "Creado por", kind: "text" },
  { key: "updatedAt", label: "Fecha de actualización", kind: "date" },
  { key: "updatedBy", label: "Actualizado por", kind: "text" },
  { key: "isActive", label: "Estado", kind: "status" },
];

const EQUIPMENT_DEFAULT_SORT: SortState = { orderBy: "name", order: "asc" };

export default function EquipmentsPage() {
  const router = useRouter();

  const manufacturingPlants = useUserSessionStore((state) => state.manufacturingPlants);
  const restoredPlant = useRestoredPlantId();
  const [filters, setFilters] = useState<{
    name: string;
    manufacturingPlantId: string;
  }>({
    manufacturingPlantId: restoredPlant,
    name: "",
  });

  const { confirm, confirmDialog } = useConfirmDialog();
  const sort = useTableSort("equipments", EQUIPMENT_SORT_OPTIONS, EQUIPMENT_DEFAULT_SORT);

  const {
    rows,
    count,
    pagination,
    isLoading,
    refresh: getData,
  } = usePaginatedList({
    key: "equipments",
    filters,
    sort: sort.sort,
    fetcher: (filters, { page, limit, ...sorting }, signal) =>
      EquipmentsService.findAllPaginated(
        {
          page,
          limit,
          ...sorting,
          manufacturingPlantId: filters.manufacturingPlantId,
          name: filters.name,
        },
        signal,
      ),
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => EquipmentsService.remove(id),
    onSuccess: () => {
      toast.success("Equipo eliminado correctamente");
      return getData();
    },
  });

  const confirmRemove = async (row: Equipment) => {
    await confirm({
      title: "Confirmar eliminación",
      description: `¿Está seguro de eliminar el equipo "${row.name}"?`,
      confirmLabel: "Confirmar",
      tone: "danger",
      action: () => removeMutation.mutateAsync(row.id),
    });
  };

  return (
    <>
      {confirmDialog}
      <PageHeader title="Equipo de protección personal">
        <Button
          data-dd-action-name="Crear equipo de EPP"
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => router.push("/equipments/form")}
        >
          Crear equipo
        </Button>
        <RefreshButton onClick={() => getData()} />
      </PageHeader>
      <FilterBar
        sort={sort}
        count={count}
        activeFilters={compactFilters(
          !!filters.manufacturingPlantId && {
            key: "manufacturingPlantId",
            label: "Planta",
            value: optionLabel(filters.manufacturingPlantId, manufacturingPlants),
            onRemove: () => setFilters({ ...filters, manufacturingPlantId: "" }),
          },
          !!filters.name && {
            key: "name",
            label: "Nombre",
            value: filters.name,
            onRemove: () => setFilters({ ...filters, name: "" }),
          },
        )}
        onClearAll={() => setFilters({ manufacturingPlantId: "", name: "" })}
      >
        <ClearFiltersButton
          visible={!!filters.name || !!filters.manufacturingPlantId}
          onClick={() => setFilters({ manufacturingPlantId: "", name: "" })}
        />
        <Grid
          size={{
            xs: 12,
            sm: 6,
            md: 3,
          }}
        >
          <SelectManufacturingPlantsOwn
            embedded
            label="Planta"
            isFilter={true}
            value={filters.manufacturingPlantId}
            onChange={(e) => {
              setFilters({
                ...filters,
                manufacturingPlantId: e.target.value,
              });
            }}
          />
        </Grid>
        <Grid
          size={{
            xs: 12,
            sm: 6,
            md: 4,
          }}
        >
          <TextField
            label="Nombre"
            fullWidth
            variant="outlined"
            value={filters.name}
            autoComplete="off"
            onChange={(e) => {
              setFilters({
                ...filters,
                name: e.target.value,
              });
            }}
          />
        </Grid>
      </FilterBar>
      <BoneSkeleton name="equipments-list" bones={listBones} loading={isLoading}>
        <CatalogTable
          sorting={sort}
          catalog="equipments"
          onActivated={getData}
          rows={rows}
          columns={columns}
          getRowKey={(row) => row.id}
          pagination={pagination}
          ariaLabel="Equipos de protección personal"
          emptyTitle="Sin registros de equipos"
          emptyDescription="No hay equipos con los filtros actuales."
          actions={(row) => (
            <RowActions>
              <EditAction onClick={() => router.push("/equipments/form?id=" + row.id)} />
              <DeleteAction onClick={() => confirmRemove(row)} />
            </RowActions>
          )}
        />
      </BoneSkeleton>
    </>
  );
}

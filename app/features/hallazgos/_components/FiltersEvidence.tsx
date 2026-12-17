import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import { Dispatch, SetStateAction, useEffect, useMemo, useState } from "react";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Dayjs } from "dayjs";

import ClearAllIcon from "@mui/icons-material/ClearAll";
import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { Paper } from "@mui/material";
import { Chip } from "@mui/material";
import { Grid } from "@mui/material";
import { TextField } from "@mui/material";
import { Button } from "@mui/material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { esES } from "@mui/x-date-pickers/locales";
import "dayjs/locale/es";
import { usePathname, useRouter, useSearchParams } from "@shared/navigation";

import { useUserSessionStore } from "@store";
import {
  CATALOG_STALE_TIME,
  EMPTY_CATALOG,
  useDebouncedFilters,
  useMainTypes,
  useZones,
} from "@hooks";
import SelectDefault from "@components/SelectDefault";
import { SecondaryType, UserOption } from "@interfaces";
import { UsersService } from "@services";
import { catalogKeys } from "@shared/libs/catalogKeys";
import { STATUS_CLOSED, STATUS_IN_PROGRESS, STATUS_OPEN } from "@shared/constants";
import { evidenceStatusColor, STATUS_CANCELLED } from "@shared/constants/semanticTones";
import { MONTH_FIRST_DATE_PICKER } from "@shared/constants/datePicker";
import FilterBar, { ActiveFilter, joinNames } from "@shared/components/FilterBar";
import type { TableSortControl } from "@hooks/useTableSort";

export interface FiltersEvidences {
  evidenceId: string;
  manufacturingPlantId: string;
  mainTypeIds: string[];
  secondaryTypeIds: string[];
  areaIds: string[];
  /**
   * "Sin zona": hallazgos cuyo lugar no tiene zona (lo que el dashboard
   * cuenta como "Sin zona"). Excluye `areaIds`: elegir uno quita el otro.
   */
  withoutArea: boolean;
  zoneIds: string[];
  responsibleIds: string[];
  states: string[];
  startDate: string;
  endDate: string;
}

/** Opción "Sin zona" del selector de Zonas (no es un id de la API). */
export const WITHOUT_AREA_OPTION = { id: "sin-zona", name: "Sin zona" };

/**
 * Zonas elegidas en el selector → filtros. "Sin zona" y las zonas se
 * excluyen: la última elección manda.
 */
export const areaSelection = (selectedIds: string[], wasWithoutArea: boolean) => {
  const pickedWithoutArea = selectedIds.includes(WITHOUT_AREA_OPTION.id);
  const areaIds = selectedIds.filter((id) => id !== WITHOUT_AREA_OPTION.id);
  if (pickedWithoutArea && (!wasWithoutArea || areaIds.length === 0)) {
    return { withoutArea: true, areaIds: [] };
  }
  return { withoutArea: false, areaIds };
};

interface Props {
  filters: FiltersEvidences;
  setFilters: Dispatch<SetStateAction<FiltersEvidences>>;
  count: number;
  // Orden de la tabla: referencia y controles en la barra.
  sort?: TableSortControl;
}

const STATUSES = [STATUS_OPEN, STATUS_IN_PROGRESS, STATUS_CLOSED, STATUS_CANCELLED];

const FiltersEvidence = ({ filters, setFilters, count, sort }: Props) => {
  // Cada estatus con su color (círculo en la lista), legible en el tema.
  const themeMode = useTheme().palette.mode;
  const STATUS_OPTIONS = useMemo(
    () =>
      STATUSES.map((status) => ({
        id: status,
        name: status,
        color: evidenceStatusColor(status, themeMode),
      })),
    [themeMode],
  );
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [localEvidenceId, setLocalEvidenceId] = useState(filters.evidenceId);

  const parseDate = (value: string): Dayjs | null => {
    if (!value) return null;

    const [day, month, year] = value.split("/");

    if (!day || !month || !year) return null;

    const parsedDate = dayjs(`${year}-${month}-${day}`);
    return parsedDate.isValid() ? parsedDate : null;
  };

  const manufacturingPlants = useUserSessionStore((state) => state.manufacturingPlants);

  const mainTypes = useMainTypes().data ?? EMPTY_CATALOG;
  const zones = useZones().data ?? EMPTY_CATALOG;

  const clearAllFilters = () => {
    setLocalEvidenceId("");
    setFilters({
      evidenceId: "",
      manufacturingPlantId: "",
      mainTypeIds: [],
      secondaryTypeIds: [],
      areaIds: [],
      withoutArea: false,
      zoneIds: [],
      responsibleIds: [],
      states: [],
      startDate: "",
      endDate: "",
    });

    if (searchParams.toString()) {
      router.replace(pathname);
    }
  };

  const areaOptions = useMemo(() => {
    const selectedPlantId = Number(filters.manufacturingPlantId);

    const filteredZones = filters.manufacturingPlantId
      ? zones.filter((zone) => Number(zone.manufacturingPlant.id) === selectedPlantId)
      : zones;

    const areasMap = new Map<string, { id: number; name: string }>();

    let anyWithoutArea = false;
    filteredZones.forEach((zone) => {
      if (!zone.area) {
        anyWithoutArea = true;
        return;
      }

      const areaId = Number(zone.area.id);

      if (!areasMap.has(String(areaId))) {
        areasMap.set(String(areaId), {
          id: areaId,
          name: zone.area.name,
        });
      }
    });

    // "Sin zona" solo si algún lugar de la planta no tiene zona (o si ya
    // viene elegida, p. ej. del dashboard, mientras cargan los lugares).
    const withoutArea = anyWithoutArea || filters.withoutArea ? [WITHOUT_AREA_OPTION] : [];
    return [...Array.from(areasMap.values()), ...withoutArea];
  }, [filters.manufacturingPlantId, filters.withoutArea, zones]);

  const filteredZones = useMemo(() => {
    const selectedPlantId = Number(filters.manufacturingPlantId);
    const selectedAreaIds = new Set(filters.areaIds.map(Number));

    return zones.filter((zone) => {
      const belongsToPlant = Number(zone.manufacturingPlant.id) === selectedPlantId;

      if (!belongsToPlant) {
        return false;
      }

      if (filters.withoutArea) {
        return !zone.area;
      }

      if (!selectedAreaIds.size) {
        return true;
      }

      return zone.area ? selectedAreaIds.has(Number(zone.area.id)) : false;
    });
  }, [filters.areaIds, filters.manufacturingPlantId, filters.withoutArea, zones]);

  // Responsables de la planta y, si hay zonas elegidas, de esas zonas (lo
  // filtra la API). Mientras llega la lista de otros filtros se sigue
  // mostrando la anterior, pero no se usa para depurar los elegidos.
  // Tras una pausa, como la lista: varias zonas elegidas seguidas son una
  // sola consulta.
  const { debounced: responsiblesScope, isPending: responsiblesScopePending } = useDebouncedFilters(
    {
      manufacturingPlantId: filters.manufacturingPlantId,
      zoneIds: filters.zoneIds,
    },
  );
  const responsiblesQuery = useQuery<UserOption[]>({
    queryKey: catalogKeys.users(responsiblesScope),
    queryFn: ({ signal }) => UsersService.findAll(responsiblesScope, signal),
    // Como los demás catálogos: sin esto se volvía a pedir la misma lista al
    // remontar el panel (RUM: dos veces la misma petición en una sesión).
    // Altas, cambios y bajas de usuarios invalidan la llave.
    staleTime: CATALOG_STALE_TIME,
    enabled: !!responsiblesScope.manufacturingPlantId,
    placeholderData: keepPreviousData,
  });
  const responsibles: UserOption[] = filters.manufacturingPlantId
    ? (responsiblesQuery.data ?? EMPTY_CATALOG)
    : EMPTY_CATALOG;
  // La lista es de los filtros vigentes (no de antes de la pausa).
  const responsiblesReady =
    !filters.manufacturingPlantId ||
    (responsiblesQuery.isSuccess &&
      !responsiblesQuery.isPlaceholderData &&
      !responsiblesScopePending);

  const filteredResponsibles = useMemo(
    () =>
      [...responsibles].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" })),
    [responsibles],
  );

  const secondaryTypes = useMemo<SecondaryType[]>(() => {
    if (!filters.mainTypeIds.length) {
      return [];
    }

    const selectedMainTypeIds = new Set(filters.mainTypeIds.map(Number));
    const mergedSecondaryTypes = mainTypes
      .filter((data) => selectedMainTypeIds.has(Number(data.id)))
      .flatMap((data) => data.secondaryTypes || []);

    const uniqueSecondaryTypes = Array.from(
      new Map(
        mergedSecondaryTypes.map((secondaryType) => [String(secondaryType.id), secondaryType]),
      ).values(),
    );

    return uniqueSecondaryTypes;
  }, [filters.mainTypeIds, mainTypes]);

  useEffect(() => {
    if (!filters.secondaryTypeIds.length) {
      return;
    }

    const allowedSecondaryTypeIds = new Set(
      secondaryTypes.map((secondaryType) => String(secondaryType.id)),
    );
    const scopedSecondaryTypeIds = filters.secondaryTypeIds.filter((id) =>
      allowedSecondaryTypeIds.has(id),
    );

    if (scopedSecondaryTypeIds.length !== filters.secondaryTypeIds.length) {
      setFilters({
        ...filters,
        secondaryTypeIds: scopedSecondaryTypeIds,
      });
    }
  }, [filters, secondaryTypes, setFilters]);

  useEffect(() => {
    if (!filters.responsibleIds.length) {
      return;
    }

    // Evita limpiar IDs al llegar desde Dashboard mientras el catálogo aún
    // carga, o contra la lista de los filtros anteriores.
    if (!responsiblesReady || !filteredResponsibles.length) {
      return;
    }

    const allowedResponsibleIds = new Set(
      filteredResponsibles.map((responsible) => String(responsible.id)),
    );

    const scopedResponsibleIds = filters.responsibleIds.filter((id) =>
      allowedResponsibleIds.has(id),
    );

    if (scopedResponsibleIds.length !== filters.responsibleIds.length) {
      setFilters({
        ...filters,
        responsibleIds: scopedResponsibleIds,
      });
    }
  }, [filteredResponsibles, filters, responsiblesReady, setFilters]);

  const [previousEvidenceId, setPreviousEvidenceId] = useState(filters.evidenceId);
  if (previousEvidenceId !== filters.evidenceId) {
    setPreviousEvidenceId(filters.evidenceId);
    setLocalEvidenceId(filters.evidenceId);
  }

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const normalizedEvidenceId = localEvidenceId.replace(/,{2,}/g, ",").replace(/^,|,$/g, "");

      setFilters((prev) => {
        if (prev.evidenceId === normalizedEvidenceId) {
          return prev;
        }

        return {
          ...prev,
          evidenceId: normalizedEvidenceId,
        };
      });
      // Más la pausa de la lista (FILTER_DEBOUNCE_MS): ~1 s en total, como antes.
    }, 600);

    return () => clearTimeout(timeoutId);
  }, [localEvidenceId, setFilters]);

  const selectedFilterChips = useMemo(() => {
    const getNamesByIds = (
      ids: string[],
      options: Array<{ id: number | string; name: string }>,
    ) => {
      const idSet = new Set(ids);
      return options.filter((option) => idSet.has(String(option.id))).map((option) => option.name);
    };

    const chips: ActiveFilter[] = [];

    if (filters.evidenceId) {
      chips.push({
        key: "evidenceId",
        label: filters.evidenceId.includes(",") ? "IDs" : "ID",
        value: filters.evidenceId,
        onRemove: () => {
          setLocalEvidenceId("");
          setFilters((prev) => ({ ...prev, evidenceId: "" }));
        },
      });
    }

    if (filters.manufacturingPlantId) {
      const plant = manufacturingPlants.find(
        (item) => String(item.id) === filters.manufacturingPlantId,
      );

      if (plant) {
        chips.push({
          key: "plant",
          label: "Planta",
          value: plant.name,
          // Igual que al cambiar la planta en su select.
          onRemove: () =>
            setFilters((prev) => ({
              ...prev,
              manufacturingPlantId: "",
              areaIds: [],
              withoutArea: false,
              zoneIds: [],
              responsibleIds: [],
            })),
        });
      }
    }

    const mainTypeNames = getNamesByIds(filters.mainTypeIds, mainTypes);
    if (mainTypeNames.length) {
      chips.push({
        key: "mainTypes",
        label: "Clasificación",
        value: joinNames(mainTypeNames),
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            mainTypeIds: [],
            secondaryTypeIds: [],
          })),
      });
    }

    const secondaryTypeNames = getNamesByIds(filters.secondaryTypeIds, secondaryTypes);
    if (secondaryTypeNames.length) {
      chips.push({
        key: "secondaryTypes",
        label: "Tipo",
        value: joinNames(secondaryTypeNames),
        onRemove: () => setFilters((prev) => ({ ...prev, secondaryTypeIds: [] })),
      });
    }

    const areaNames = filters.withoutArea
      ? [WITHOUT_AREA_OPTION.name]
      : getNamesByIds(filters.areaIds, areaOptions);
    if (areaNames.length) {
      chips.push({
        key: "areas",
        label: "Zonas",
        value: joinNames(areaNames),
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            areaIds: [],
            withoutArea: false,
            zoneIds: [],
            responsibleIds: [],
          })),
      });
    }

    const zoneNames = getNamesByIds(filters.zoneIds, filteredZones);
    if (zoneNames.length) {
      chips.push({
        key: "zones",
        label: "Lugar",
        value: joinNames(zoneNames),
        onRemove: () => setFilters((prev) => ({ ...prev, zoneIds: [], responsibleIds: [] })),
      });
    }

    const responsibleNames = getNamesByIds(filters.responsibleIds, filteredResponsibles);
    if (responsibleNames.length) {
      chips.push({
        key: "responsibles",
        label: "Responsables",
        value: joinNames(responsibleNames),
        onRemove: () => setFilters((prev) => ({ ...prev, responsibleIds: [] })),
      });
    }

    const stateNames = getNamesByIds(filters.states, STATUS_OPTIONS);
    if (stateNames.length) {
      chips.push({
        key: "states",
        label: "Estatus",
        value: joinNames(stateNames),
        onRemove: () => setFilters((prev) => ({ ...prev, states: [] })),
      });
    }

    if (filters.startDate) {
      chips.push({
        key: "startDate",
        label: "Desde",
        value: filters.startDate,
        onRemove: () => setFilters((prev) => ({ ...prev, startDate: "" })),
      });
    }

    if (filters.endDate) {
      chips.push({
        key: "endDate",
        label: "Hasta",
        value: filters.endDate,
        onRemove: () => setFilters((prev) => ({ ...prev, endDate: "" })),
      });
    }

    return chips;
  }, [
    filters,
    areaOptions,
    filteredZones,
    filteredResponsibles,
    mainTypes,
    manufacturingPlants,
    secondaryTypes,
    setFilters,
    STATUS_OPTIONS,
  ]);

  const hasFiltersToClear = useMemo(
    () =>
      !!filters.evidenceId ||
      !!filters.manufacturingPlantId ||
      filters.mainTypeIds.length > 0 ||
      filters.secondaryTypeIds.length > 0 ||
      filters.areaIds.length > 0 ||
      filters.withoutArea ||
      filters.zoneIds.length > 0 ||
      filters.responsibleIds.length > 0 ||
      filters.states.length > 0 ||
      !!filters.startDate ||
      !!filters.endDate ||
      !!localEvidenceId,
    [
      filters.evidenceId,
      filters.manufacturingPlantId,
      filters.mainTypeIds.length,
      filters.secondaryTypeIds.length,
      filters.areaIds.length,
      filters.withoutArea,
      filters.zoneIds.length,
      filters.responsibleIds.length,
      filters.states.length,
      filters.startDate,
      filters.endDate,
      localEvidenceId,
    ],
  );

  return (
    <FilterBar
      sort={sort}
      count={count}
      activeFilters={selectedFilterChips}
      onClearAll={clearAllFilters}
    >
      <Grid
        size={{
          xs: 12,
          sm: 12,
          md: 12,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          {selectedFilterChips.length > 0 ? (
            selectedFilterChips.map((chip) => (
              <Chip
                key={chip.key}
                label={`${chip.label}: ${chip.value}`}
                size="small"
                variant="filled"
                color="primary"
              />
            ))
          ) : (
            <Chip label="Sin filtros seleccionados" size="small" variant="filled" />
          )}

          {hasFiltersToClear && (
            <Button
              variant="contained"
              size="small"
              startIcon={<ClearAllIcon />}
              onClick={clearAllFilters}
              color="secondary"
            >
              Limpiar filtros
            </Button>
          )}
        </Box>
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <Paper>
          <TextField
            label="ID(s)"
            fullWidth
            value={localEvidenceId}
            autoComplete="off"
            onChange={(event) =>
              setLocalEvidenceId(event.target.value.replace(/[^\d,]/g, "").replace(/,{2,}/g, ","))
            }
            placeholder="IDs separadas por coma"
            slotProps={{
              htmlInput: { inputMode: "text", pattern: "[0-9,]*" },
            }}
          />
        </Paper>
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectManufacturingPlantsOwn
          restoreSelection={!filters.evidenceId}
          embedded
          label="Planta"
          isFilter={true}
          value={filters.manufacturingPlantId}
          onChange={(e) => {
            setFilters({
              ...filters,
              manufacturingPlantId: e.target.value,
              areaIds: [],
              withoutArea: false,
              zoneIds: [],
              responsibleIds: [],
            });
          }}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={mainTypes}
          label="Clasificación"
          multiple={true}
          isFilter={true}
          value={filters.mainTypeIds}
          onChange={(_, newValue) => {
            setFilters({
              ...filters,
              secondaryTypeIds: [],
              mainTypeIds: Array.isArray(newValue) ? newValue.map((item) => String(item.id)) : [],
            });
          }}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={secondaryTypes}
          label="Tipo"
          multiple={true}
          isFilter={true}
          value={filters.secondaryTypeIds}
          onChange={(_, newValue) =>
            setFilters({
              ...filters,
              secondaryTypeIds: Array.isArray(newValue)
                ? newValue.map((item) => String(item.id))
                : [],
            })
          }
          helperText={!filters.mainTypeIds.length ? "Seleccione una clasificación" : ""}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={areaOptions}
          label="Zonas"
          multiple={true}
          isFilter={true}
          value={filters.withoutArea ? [WITHOUT_AREA_OPTION.id] : filters.areaIds}
          onChange={(_, newValue) =>
            setFilters({
              ...filters,
              ...areaSelection(
                Array.isArray(newValue) ? newValue.map((item) => String(item.id)) : [],
                filters.withoutArea,
              ),
              zoneIds: [],
              responsibleIds: [],
            })
          }
          helperText={!filters.manufacturingPlantId ? "Seleccione una planta" : ""}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={filteredZones}
          label="Lugar"
          multiple={true}
          isFilter={true}
          value={filters.zoneIds}
          onChange={(_, newValue) =>
            setFilters((prev) => ({
              ...prev,
              zoneIds: Array.isArray(newValue) ? newValue.map((item) => String(item.id)) : [],
              responsibleIds: [],
            }))
          }
          helperText={!filters.manufacturingPlantId ? "Seleccione una planta" : ""}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={filteredResponsibles}
          label="Responsables"
          multiple={true}
          isFilter={true}
          value={filters.responsibleIds}
          onChange={(_, newValue) =>
            setFilters({
              ...filters,
              responsibleIds: Array.isArray(newValue)
                ? newValue.map((item) => String(item.id))
                : [],
            })
          }
          helperText={!filters.manufacturingPlantId ? "Seleccione una planta" : ""}
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <SelectDefault
          data={STATUS_OPTIONS}
          label="Estatus"
          multiple={true}
          isFilter={true}
          value={filters.states}
          onChange={(_, newValue) =>
            setFilters({
              ...filters,
              states: Array.isArray(newValue) ? newValue.map((item) => String(item.id)) : [],
            })
          }
        />
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <LocalizationProvider
          dateAdapter={AdapterDayjs}
          adapterLocale="es"
          localeText={esES.components.MuiLocalizationProvider.defaultProps.localeText}
        >
          <Paper>
            <DatePicker
              label="Fecha inicio"
              format="DD/MM/YYYY"
              {...MONTH_FIRST_DATE_PICKER}
              value={parseDate(filters.startDate)}
              maxDate={parseDate(filters.endDate) || dayjs()}
              onChange={(newValue: Dayjs | null) =>
                setFilters({
                  ...filters,
                  startDate: newValue ? newValue.format("DD/MM/YYYY") : "",
                })
              }
              slotProps={{
                field: {
                  clearable: true,
                  onClear: () =>
                    setFilters({
                      ...filters,
                      startDate: "",
                    }),
                },
                textField: {
                  fullWidth: true,
                },
              }}
            />
          </Paper>
        </LocalizationProvider>
      </Grid>
      <Grid
        size={{
          xs: 12,
          sm: 3,
          md: 2,
        }}
      >
        <LocalizationProvider
          dateAdapter={AdapterDayjs}
          adapterLocale="es"
          localeText={esES.components.MuiLocalizationProvider.defaultProps.localeText}
        >
          <Paper>
            <DatePicker
              label="Fecha fin"
              format="DD/MM/YYYY"
              {...MONTH_FIRST_DATE_PICKER}
              value={parseDate(filters.endDate)}
              minDate={parseDate(filters.startDate) || undefined}
              maxDate={dayjs()}
              onChange={(newValue: Dayjs | null) =>
                setFilters({
                  ...filters,
                  endDate: newValue ? newValue.format("DD/MM/YYYY") : "",
                })
              }
              slotProps={{
                field: {
                  clearable: true,
                  onClear: () =>
                    setFilters({
                      ...filters,
                      endDate: "",
                    }),
                },
                textField: {
                  fullWidth: true,
                },
              }}
            />
          </Paper>
        </LocalizationProvider>
      </Grid>
    </FilterBar>
  );
};

export default FiltersEvidence;

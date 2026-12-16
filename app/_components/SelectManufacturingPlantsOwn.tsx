import { useEffect, useRef } from "react";
import { FormHelperText, Grid } from "@mui/material";
import type { GridProps, SelectChangeEvent } from "@mui/material";

import { EMPTY_CATALOG, useManufacturingPlants } from "@hooks";
import { useUserSessionStore } from "@store";
import { usePlantSelectionStore } from "@store/plantSelection.store";
import { readLastPlant, restoredPlantId } from "@shared/utils/lastPlant";
import SelectDefault from "./SelectDefault";

interface CommonProps {
  isFilter?: boolean;
  error?: string;
  disabled?: boolean;
  size?: GridProps["size"];
  // Para campos que ya tienen su contenedor Grid o se muestran en un encabezado.
  embedded?: boolean;
  label?: string;
  name?: string;
  validationEmpty?: boolean;
  restoreSelection?: boolean;
  defaultToFirst?: boolean;
  // Los formularios de administracion pueden necesitar el catalogo completo.
  source?: "session" | "catalog";
}

type Props = CommonProps &
  (
    | { multiple?: false; value: string; onChange: (event: SelectChangeEvent<string>) => void }
    | { multiple: true; value: string[]; onValuesChange: (values: string[]) => void }
  );

export default function SelectManufacturingPlantsOwn(props: Props) {
  const {
    isFilter = false,
    error,
    disabled,
    size = { xs: 12, sm: 6, md: 3 },
    embedded = false,
    label: labelProp,
    name,
    validationEmpty = false,
    restoreSelection = true,
    defaultToFirst = false,
    source = "session",
  } = props;
  // Fuera del destructuring: React Compiler no optimiza un valor por defecto
  // condicional (y el selector de planta está en casi todas las pantallas).
  const label = labelProp ?? (props.multiple ? "Plantas" : "Planta");
  const sessionPlants = useUserSessionStore((state) => state.manufacturingPlants);
  const userId = useUserSessionStore((state) => state.id);
  const catalog = useManufacturingPlants({ enabled: source === "catalog" });
  const plants = source === "catalog" ? (catalog.data ?? EMPTY_CATALOG) : sessionPlants;
  const storeRemembered = usePlantSelectionStore((state) => state.byUser[userId]);
  const select = usePlantSelectionStore((state) => state.select);
  const restored = useRef<{ userId: number; remembered: string | null } | null>(null);
  const isMultiple = props.multiple === true;
  const singleValue = isMultiple ? "" : props.value;
  const singleOnChange = isMultiple ? undefined : props.onChange;

  useEffect(() => {
    // Las asignaciones multiples nunca cambian la planta de trabajo ni se autocompletan.
    if (isMultiple || !singleOnChange || disabled || !restoreSelection || !userId || !plants.length)
      return;
    // Leer localStorage solo dentro del efecto (nunca en el render).
    const remembered = storeRemembered ?? readLastPlant(userId);
    const first = restored.current?.userId !== userId;
    const preferenceChanged = !first && restored.current?.remembered !== remembered;
    restored.current = { userId, remembered };
    // Un registro, borrador o enlace explicito tiene prioridad al montar.
    if ((first && singleValue) || (!first && (!isFilter || !preferenceChanged))) return;
    const next = restoredPlantId(plants, userId, remembered, defaultToFirst);
    if (next !== singleValue)
      singleOnChange({ target: { value: next, name: name ?? "" } } as SelectChangeEvent<string>);
  }, [
    isMultiple,
    singleValue,
    singleOnChange,
    disabled,
    restoreSelection,
    defaultToFirst,
    userId,
    plants,
    storeRemembered,
    isFilter,
    name,
  ]);

  const field = (
    <>
      <SelectDefault
        data={
          props.multiple
            ? [
                { id: -1, name: props.value.length === plants.length ? "Ninguno" : "Todos" },
                ...plants
                  .map((plant) => ({ ...plant, id: plant.name }))
                  .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" })),
              ]
            : plants
        }
        label={label}
        multiple={props.multiple}
        value={props.value}
        onChange={(event, options) => {
          if (props.multiple) {
            props.onValuesChange(
              Array.isArray(options)
                ? options.some((plant) => plant.id === -1)
                  ? props.value.length === plants.length
                    ? []
                    : plants.map((plant) => plant.name)
                  : options.map((plant) => plant.name)
                : [],
            );
          } else {
            restored.current = { userId, remembered: event.target.value };
            select(userId, event.target.value);
            props.onChange(event);
          }
        }}
        isFilter={isFilter}
        disabled={disabled}
        name={name}
        validationEmpty={validationEmpty}
        loading={source === "catalog" && catalog.isLoading}
      />
      {error && (
        <FormHelperText data-error-for={name || "manufacturingPlantId"} error>
          {error}
        </FormHelperText>
      )}
    </>
  );
  return embedded ? field : <Grid size={size}>{field}</Grid>;
}

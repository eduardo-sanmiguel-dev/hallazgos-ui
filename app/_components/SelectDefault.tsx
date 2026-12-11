import { useId } from "react";
import { Box } from "@mui/material";
import { Paper } from "@mui/material";
import { Autocomplete } from "@mui/material";
import { Checkbox } from "@mui/material";
import { CircularProgress } from "@mui/material";
import { TextField } from "@mui/material";
import { Typography } from "@mui/material";
import CheckBoxOutlineBlankIcon from "@mui/icons-material/CheckBoxOutlineBlank";
import CheckBoxIcon from "@mui/icons-material/CheckBox";
import { isMoreOptions, limitedFilterOptions } from "@shared/utils/autocompleteLimit";
//import { FormHelperText } from "@mui/material";

/** Círculo de referencia del color de una opción (el nombre ya lo dice). */
const ColorDot = ({ color }: { color: string }) => (
  <Box
    component="span"
    aria-hidden
    sx={{
      width: 12,
      height: 12,
      borderRadius: "50%",
      flexShrink: 0,
      mr: 1.25,
      backgroundColor: color,
    }}
  />
);

// Hasta 100 opciones dibujadas; con más, escribir afina (autocompleteLimit).
const filterOptions = limitedFilterOptions<any>();

// Con más opciones de las que caben sin desplazar, se avisa que se puede
// escribir: en RUM se vio a alguien recorrer y arrastrar la lista de "Tipo"
// antes de descubrir que filtrar escribiendo era más rápido.
const SEARCH_HINT_MIN_OPTIONS = 8;
const SEARCH_HINT = "Escribe para buscar";

const icon = <CheckBoxOutlineBlankIcon fontSize="small" />;
const checkedIcon = <CheckBoxIcon fontSize="small" />;

interface Props {
  value: string | string[];
  onChange: (event: any, newValue: any) => void;
  // Una opción con `color` muestra un círculo de ese color antes del nombre
  // (p. ej. estatus de hallazgo).
  data: any[];
  label: string;
  multiple?: boolean;
  isFilter?: boolean;
  helperText?: string;
  attention?: string;
  validationEmpty?: boolean;
  disabled?: boolean;
  name?: string;
  // Opciones en camino: spinner en el campo y "Cargando…" al abrir la lista.
  loading?: boolean;
}

export default function SelectDefault({
  value,
  onChange,
  data,
  label,
  multiple = false,
  isFilter = false,
  helperText,
  attention,
  validationEmpty = false,
  disabled = false,
  name = "",
  loading = false,
}: Props) {
  const autocompleteId = useId();
  // `helperText` es lo que falta elegir antes (p. ej. "Seleccione una
  // clasificación"). Antes deshabilitaba el campo: en celular se tocaba
  // varias veces sin respuesta (rage click en RUM). Ahora abre y lo explica.
  const blocked = !!helperText;
  const selectedOption = multiple
    ? data.filter((item) => (Array.isArray(value) ? value.includes(String(item.id)) : false))
    : data.find((item) => String(item.id) === value) || null;

  return (
    <Paper>
      <Autocomplete
        id={autocompleteId}
        fullWidth
        multiple={multiple}
        value={selectedOption}
        onChange={(_, newValue) => {
          // Crear un objeto similar a SelectChangeEvent para mantener compatibilidad
          const syntheticEvent = {
            target: {
              value: multiple
                ? Array.isArray(newValue)
                  ? newValue.map((item) => String(item.id))
                  : []
                : newValue
                  ? String(newValue.id)
                  : "",
              name: name,
            },
          };
          onChange(syntheticEvent as any, newValue);
        }}
        options={blocked ? [] : data}
        filterOptions={filterOptions}
        getOptionDisabled={(option) => isMoreOptions(option)}
        disableCloseOnSelect={multiple}
        getOptionLabel={(option) => option.name || ""}
        isOptionEqualToValue={(option, value) => option.id === value?.id}
        renderOption={(props, option, { selected }) => {
          // Por id: puede haber nombres repetidos (p. ej. zonas de distintas
          // plantas) y MUI usa la etiqueta como key.
          const { key: _key, ...optionProps } = props;

          if (isMoreOptions(option)) {
            return (
              <li key={option.id} {...optionProps}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {option.name}
                </Typography>
              </li>
            );
          }

          return (
            <li key={option.id} {...optionProps}>
              {multiple && (
                <Checkbox icon={icon} checkedIcon={checkedIcon} checked={selected} sx={{ mr: 1 }} />
              )}
              {option.color && <ColorDot color={option.color} />}
              {option.name || ""}
            </li>
          );
        }}
        renderValue={(selected) => {
          if (multiple) {
            const text = (selected as Array<{ name?: string }>)
              .map((item) => item.name || "")
              .join(", ");

            return (
              <Box
                component="span"
                sx={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  display: "block",
                  maxWidth: "100%",
                }}
              >
                {text}
              </Box>
            );
          }

          return (selected as { name?: string } | null)?.name || "";
        }}
        disabled={disabled}
        loading={loading}
        loadingText="Cargando…"
        renderInput={(params) => (
          <TextField
            {...params}
            slotProps={{
              ...params.slotProps,
              input: {
                ...params.slotProps.input,
                ...(loading && {
                  endAdornment: (
                    <>
                      <CircularProgress
                        color="inherit"
                        size={18}
                        aria-label={`Cargando ${label}`}
                      />
                      {params.slotProps.input.endAdornment}
                    </>
                  ),
                }),
              },
            }}
            label={label}
            // MUI lo muestra solo con el campo enfocado (la etiqueta arriba).
            placeholder={
              !blocked &&
              data.length >= SEARCH_HINT_MIN_OPTIONS &&
              (Array.isArray(value) ? value.length === 0 : !value)
                ? SEARCH_HINT
                : undefined
            }
            error={
              !validationEmpty ? false : Array.isArray(value) ? value.length === 0 : value === ""
            }
            helperText={helperText || attention}
            name={name}
          />
        )}
        noOptionsText={blocked ? helperText : "No hay opciones"}
        clearText="Limpiar"
        openText="Abrir"
        closeText="Cerrar"
        {...(isFilter && { clearOnEscape: true })}
      />
    </Paper>
  );
}

/* import { Paper } from "@mui/material";
import { InputLabel } from "@mui/material";
import { MenuItem } from "@mui/material";
import { FormControl } from "@mui/material";
import { Select, SelectChangeEvent } from "@mui/material";
import { FormHelperText } from "@mui/material";

interface Props {
  value: string;
  onChange: (event: SelectChangeEvent<string>) => void;
  data: any[];
  label: string;
  isFilter?: boolean;
  helperText?: string;
  attention?: string;
  validationEmpty?: boolean;
  disabled?: boolean;
  name?: string;
}

export default function SelectDefault({
  value,
  onChange,
  data,
  label,
  isFilter = false,
  helperText,
  attention,
  validationEmpty = false,
  disabled = false,
  name = "",
}: Props) {
  return (
    <Paper>
      <FormControl
        fullWidth
        error={!validationEmpty ? false : value === "" ? true : false}
      >
        <InputLabel id={`${label}-simple-select-helper-label`}>
          {label}
        </InputLabel>
        <Select
          labelId={`${label}-simple-select-helper-label`}
          id={`${label}-simple-select-helper`}
          value={value}
          label={label}
          onChange={onChange}
          disabled={!!helperText || disabled}
          name={name}
        >
          {isFilter && (
            <MenuItem value="">
              <em>Ninguno</em>
            </MenuItem>
          )}

          {data.map((item) => (
            <MenuItem key={item.id} value={item.id}>
              {item.name}
            </MenuItem>
          ))}
        </Select>
        {helperText && <FormHelperText>{helperText}</FormHelperText>}
        {attention && <FormHelperText>{attention}</FormHelperText>}
      </FormControl>
    </Paper>
  );
} */

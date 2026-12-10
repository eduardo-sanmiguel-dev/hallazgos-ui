import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";
import { useSearchParams } from "@shared/navigation";

import { Grid } from "@mui/material";
import { TextField } from "@mui/material";
import { toast } from "sonner";
import { FormHelperText } from "@mui/material";
import { FormControl } from "@mui/material";
import { Select, SelectChangeEvent } from "@mui/material";
import { InputLabel } from "@mui/material";
import { MenuItem } from "@mui/material";

import { SecondaryTypesService } from "@services";
import SelectMainTypes from "@components/SelectMainTypes";
import { useMainTypes } from "@hooks/useCatalogs";
import { useFormFieldErrors } from "@hooks/useFieldErrors";
import { useLeaveConfirm } from "@hooks/useLeaveConfirm";
import { isEditRecordPending, useEditRecord } from "@hooks/useEditRecord";
import PageHeader from "@shared/components/PageHeader";
import FormContainer from "@shared/components/FormContainer";
import FormSection from "@shared/components/FormSection";
import FormActions from "@shared/components/FormActions";
import EditRecordState from "@shared/components/EditRecordState";
import formBones from "./secondary-types-form.bones.json";
import { markJustSaved, savedRecordIds } from "@shared/utils/justSaved";

const LIST_HREF = "/secondary-types";

// Esqueleto de la edición, medido de esta pantalla (pnpm bones).
const BONES = { name: "secondary-types-form", data: formBones };

const SecondaryTypesFormPage = () => {
  const [form, setForm] = useState({
    name: "",
    mainTypeId: "",
    typeResponsible: "",
  });

  const mainTypesQuery = useMainTypes();
  const router = useRouter();
  const searchParams = useSearchParams();
  const idCurrent = Number(searchParams.get("id") || 0);

  // Cada error se quita al cambiar su campo; los demás siguen marcados.
  const { failAll, failFromApi, errorOf, fieldProps } = useFormFieldErrors(form);
  const leave = useLeaveConfirm(form, { isEditing: !!idCurrent });

  const record = useEditRecord(
    "secondary-types",
    idCurrent,
    SecondaryTypesService.findOne,
    (data) => {
      const loaded = {
        name: data.name,
        mainTypeId: `${data.mainType.id}`,
        // Hay registros sin responsable: al guardar se pide elegirlo.
        typeResponsible: data.typeResponsible ?? "",
      };
      setForm(loaded);
      leave.markPristine(loaded);
    },
  );

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof SecondaryTypesService.create>[0]) =>
      idCurrent
        ? SecondaryTypesService.update(idCurrent, payload)
        : SecondaryTypesService.create(payload),
    onSuccess: (saved) => {
      toast.success(
        idCurrent
          ? "Tipo de criterio actualizado correctamente"
          : "Tipo de criterio creado correctamente",
      );
      // La lista lo enfatiza al volver (change blindness).
      markJustSaved(LIST_HREF, savedRecordIds(saved, idCurrent), idCurrent ? "updated" : "created");
      router.push(LIST_HREF);
    },
    onError: (error) => failFromApi(error),
  });

  const save = () => {
    const nameClean = form.name.trim();
    const mainTypeId = Number(form.mainTypeId);
    const typeResponsible = form.typeResponsible;

    // Todo lo que falta, en el orden de la pantalla.
    if (
      failAll({
        name: !nameClean ? "Escribe el nombre." : undefined,
        mainTypeId: !mainTypeId
          ? "Selecciona el criterio."
          : mainTypesQuery.isPending
            ? "Espera a que termine de cargar el catálogo."
            : !(mainTypesQuery.data ?? []).some(
                  (item) => item.id === mainTypeId && item.isActive !== false,
                )
              ? "El criterio seleccionado ya no está disponible. Selecciona otro."
              : undefined,
        typeResponsible: !typeResponsible ? "Selecciona el responsable." : undefined,
      })
    ) {
      return;
    }

    const payload = {
      name: nameClean,
      mainTypeId,
      typeResponsible,
    };

    saveMutation.mutate(payload);
  };

  const title = idCurrent ? "Editar tipo de criterio" : "Nuevo tipo de criterio";

  if (isEditRecordPending(record.status)) {
    return (
      <EditRecordState
        bones={BONES}
        status={record.status}
        onRetry={record.retry}
        title={title}
        notFoundTitle="Tipo de criterio no encontrado"
        listHref={LIST_HREF}
      />
    );
  }

  return (
    <FormContainer bones={BONES}>
      <PageHeader title={title} breadcrumbs onNavigate={leave.go} />
      <FormSection
        title="Datos del tipo de criterio"
        description="A qué criterio pertenece y qué área le da seguimiento."
      >
        <Grid size={{ xs: 12 }}>
          <TextField
            {...fieldProps("name")}
            required
            label="Nombre"
            variant="outlined"
            fullWidth
            autoComplete="off"
            value={form.name}
            onChange={(e) =>
              setForm({
                ...form,
                name: e.target.value,
              })
            }
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectMainTypes
            value={form.mainTypeId}
            onChange={(e) =>
              setForm({
                ...form,
                mainTypeId: e.target.value,
              })
            }
          />
          {errorOf("mainTypeId") && (
            <FormHelperText data-error-for="mainTypeId" error>
              {errorOf("mainTypeId")}
            </FormHelperText>
          )}
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl fullWidth required error={!!errorOf("typeResponsible")}>
            <InputLabel id="responsible-type-select-label">Responsable</InputLabel>
            <Select
              labelId="responsible-type-select-label"
              id="responsible-type-select"
              value={form.typeResponsible}
              label="Responsable *"
              onChange={(e: SelectChangeEvent) =>
                setForm({
                  ...form,
                  typeResponsible: e.target.value as string,
                })
              }
            >
              <MenuItem value="Mantenimiento">Mantenimiento</MenuItem>
              <MenuItem value="Seguridad">Seguridad</MenuItem>
            </Select>
            {errorOf("typeResponsible") && (
              <FormHelperText data-error-for="typeResponsible" error>
                {errorOf("typeResponsible")}
              </FormHelperText>
            )}
          </FormControl>
        </Grid>
      </FormSection>
      <FormActions
        saveActionName="Guardar tipo de criterio"
        onCancel={() => leave.go(LIST_HREF)}
        onSave={save}
        isSaving={saveMutation.isPending}
      />
      {leave.confirmDialog}
    </FormContainer>
  );
};

export default SecondaryTypesFormPage;

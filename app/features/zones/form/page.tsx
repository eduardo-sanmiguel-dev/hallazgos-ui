import { useMemo, useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";
import { useSearchParams } from "@shared/navigation";

import { Grid } from "@mui/material";
import { TextField } from "@mui/material";
import { toast } from "sonner";
import { FormHelperText } from "@mui/material";

import { ZonesService } from "@services";
import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import SelectDefault from "@components/SelectDefault";
import { useAreas } from "@hooks";
import { useFormFieldErrors } from "@hooks/useFieldErrors";
import { useLeaveConfirm } from "@hooks/useLeaveConfirm";
import { isEditRecordPending, useEditRecord } from "@hooks/useEditRecord";
import PageHeader from "@shared/components/PageHeader";
import FormContainer from "@shared/components/FormContainer";
import FormSection from "@shared/components/FormSection";
import FormActions from "@shared/components/FormActions";
import EditRecordState from "@shared/components/EditRecordState";
import formBones from "./zones-form.bones.json";
import { markJustSaved, savedRecordIds } from "@shared/utils/justSaved";

const LIST_HREF = "/zones";

// Esqueleto de la edición, medido de esta pantalla (pnpm bones).
const BONES = { name: "zones-form", data: formBones };

const ZonesFormPage = () => {
  const [form, setForm] = useState({
    name: "",
    manufacturingPlantId: "",
    areaId: "",
  });

  const router = useRouter();
  const searchParams = useSearchParams();
  const idCurrent = Number(searchParams.get("id") || 0);

  // Cada error se quita al cambiar su campo; los demás siguen marcados.
  const { failAll, failFromApi, errorOf, fieldProps } = useFormFieldErrors(form);
  const leave = useLeaveConfirm(form, {
    isEditing: !!idCurrent,
    ignoreOnCreate: ["manufacturingPlantId"],
  });

  const record = useEditRecord("zones", idCurrent, ZonesService.findOne, (data) => {
    const loaded = {
      name: data.name,
      manufacturingPlantId: `${data.manufacturingPlant.id}`,
      areaId: data.area?.id ? `${data.area.id}` : "",
    };
    setForm(loaded);
    leave.markPristine(loaded);
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof ZonesService.create>[0]) =>
      idCurrent ? ZonesService.update(idCurrent, payload) : ZonesService.create(payload),
    onSuccess: (saved) => {
      toast.success(idCurrent ? "Lugar actualizado correctamente" : "Lugar creado correctamente");
      // La lista lo enfatiza al volver (change blindness).
      markJustSaved(LIST_HREF, savedRecordIds(saved, idCurrent), idCurrent ? "updated" : "created");
      router.push(LIST_HREF);
    },
    onError: (error) => failFromApi(error),
  });

  const save = () => {
    const nameClean = form.name.trim();
    const manufacturingPlantId = Number(form.manufacturingPlantId);

    // Todo lo que falta, en el orden de la pantalla.
    if (
      failAll({
        name: !nameClean ? "Escribe el nombre." : undefined,
        manufacturingPlantId: !manufacturingPlantId ? "Selecciona la planta." : undefined,
      })
    ) {
      return;
    }

    saveMutation.mutate({
      name: nameClean,
      manufacturingPlantId,
      areaId: form.areaId ? Number(form.areaId) : null,
    });
  };

  const { data: allAreas } = useAreas();
  const areas = useMemo(
    () =>
      [...(allAreas ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, "es", { sensitivity: "base" }),
      ),
    [allAreas],
  );

  const title = idCurrent ? "Editar lugar" : "Nuevo lugar";

  if (isEditRecordPending(record.status)) {
    return (
      <EditRecordState
        bones={BONES}
        status={record.status}
        onRetry={record.retry}
        title={title}
        notFoundTitle="Lugar no encontrado"
        listHref={LIST_HREF}
      />
    );
  }

  return (
    <FormContainer bones={BONES}>
      <PageHeader title={title} breadcrumbs onNavigate={leave.go} />
      <FormSection
        title="Datos del lugar"
        description="Nombre del lugar, la planta donde está y, si aplica, su zona."
      >
        <Grid size={{ xs: 12, sm: 4 }}>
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
        <Grid size={{ xs: 12, sm: 4 }}>
          <SelectManufacturingPlantsOwn
            embedded
            source="catalog"
            value={form.manufacturingPlantId}
            onChange={(e) =>
              setForm({
                ...form,
                manufacturingPlantId: e.target.value,
              })
            }
          />
          {errorOf("manufacturingPlantId") && (
            <FormHelperText data-error-for="manufacturingPlantId" error>
              {errorOf("manufacturingPlantId")}
            </FormHelperText>
          )}
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <SelectDefault
            data={areas}
            label="Zona (opcional)"
            value={form.areaId}
            onChange={(e) =>
              setForm({
                ...form,
                areaId: e.target.value,
              })
            }
            isFilter={true}
          />
        </Grid>
      </FormSection>
      <FormActions
        saveActionName="Guardar zona"
        onCancel={() => leave.go(LIST_HREF)}
        onSave={save}
        isSaving={saveMutation.isPending}
      />
      {leave.confirmDialog}
    </FormContainer>
  );
};

export default ZonesFormPage;

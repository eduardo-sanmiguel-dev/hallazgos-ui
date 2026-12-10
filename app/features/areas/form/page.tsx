import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";
import { useSearchParams } from "@shared/navigation";

import { Grid } from "@mui/material";
import { TextField } from "@mui/material";
import { toast } from "sonner";

import { AreasService } from "@services";
import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import { useFormFieldErrors } from "@hooks/useFieldErrors";
import { useLeaveConfirm } from "@hooks/useLeaveConfirm";
import { isEditRecordPending, useEditRecord } from "@hooks/useEditRecord";
import PageHeader from "@shared/components/PageHeader";
import FormContainer from "@shared/components/FormContainer";
import FormSection from "@shared/components/FormSection";
import FormActions from "@shared/components/FormActions";
import EditRecordState from "@shared/components/EditRecordState";
import formBones from "./areas-form.bones.json";
import AreaImageCoordinateSelector, {
  type AreaMarkedPoint,
} from "../_components/AreaImageCoordinateSelector";
import { PLANT_PLAN } from "../_lib/plantPlan";
import { markJustSaved, savedRecordIds } from "@shared/utils/justSaved";

const LIST_HREF = "/areas";

// Esqueleto de la edición, medido de esta pantalla (pnpm bones).
const BONES = { name: "areas-form", data: formBones };

const AreasFormPage = () => {
  const [pointToPersist, setPointToPersist] = useState<AreaMarkedPoint | null>(null);
  const [form, setForm] = useState({
    name: "",
    manufacturingPlantId: "",
  });

  const router = useRouter();
  const searchParams = useSearchParams();
  const idCurrent = Number(searchParams.get("id") || 0);

  // Cada error se quita al cambiar su campo; los demás siguen marcados.
  const { failAll, failFromApi, errorOf, fieldProps } = useFormFieldErrors(form);
  // El punto del plano también cuenta como captura. Con una sola planta, el
  // selector la elige solo: al crear no cuenta.
  const leave = useLeaveConfirm(
    { ...form, point: pointToPersist },
    { isEditing: !!idCurrent, ignoreOnCreate: ["manufacturingPlantId"] },
  );

  const record = useEditRecord("areas", idCurrent, AreasService.findOne, (data) => {
    const loaded = {
      name: data.name,
      manufacturingPlantId: `${data.manufacturingPlant?.id || ""}`,
    };
    const point =
      data.coordinateX !== null &&
      data.coordinateX !== undefined &&
      data.coordinateY !== null &&
      data.coordinateY !== undefined
        ? {
            x: data.coordinateX,
            y: data.coordinateY,
            zoom: data.zoomLevel || 1,
          }
        : null;
    setForm(loaded);
    setPointToPersist(point);
    leave.markPristine({ ...loaded, point });
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof AreasService.create>[0]) =>
      idCurrent ? AreasService.update(idCurrent, payload) : AreasService.create(payload),
    onSuccess: (saved) => {
      toast.success(idCurrent ? "Zona actualizada correctamente" : "Zona creada correctamente");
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
      ...(pointToPersist && {
        coordinateX: pointToPersist.x,
        coordinateY: pointToPersist.y,
        zoomLevel: pointToPersist.zoom,
      }),
    });
  };

  const title = idCurrent ? "Editar zona" : "Nueva zona";

  if (isEditRecordPending(record.status)) {
    return (
      <EditRecordState
        bones={BONES}
        status={record.status}
        onRetry={record.retry}
        title={title}
        notFoundTitle="Zona no encontrada"
        listHref={LIST_HREF}
      />
    );
  }

  return (
    <FormContainer bones={BONES}>
      <PageHeader title={title} breadcrumbs onNavigate={leave.go} />
      <FormSection
        title="Datos de la zona"
        description="Nombre de la zona y planta a la que pertenece."
      >
        <Grid size={{ xs: 12, sm: 6 }}>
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
        <SelectManufacturingPlantsOwn
          size={{ xs: 12, sm: 6 }}
          value={form.manufacturingPlantId}
          onChange={(e) =>
            setForm({
              ...form,
              manufacturingPlantId: e.target.value,
            })
          }
          error={errorOf("manufacturingPlantId")}
        />
      </FormSection>
      <FormSection
        title="Ubicación en el plano"
        description="Opcional: marca en el plano dónde está la zona."
      >
        <Grid size={{ xs: 12 }} sx={{ display: "flex" }}>
          <AreaImageCoordinateSelector
            plan={PLANT_PLAN}
            initialPoint={pointToPersist}
            onPointChange={setPointToPersist}
          />
        </Grid>
      </FormSection>
      <FormActions
        saveActionName="Guardar lugar"
        onCancel={() => leave.go(LIST_HREF)}
        onSave={save}
        isSaving={saveMutation.isPending}
      />
      {leave.confirmDialog}
    </FormContainer>
  );
};

export default AreasFormPage;

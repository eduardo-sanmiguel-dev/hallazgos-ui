import { useMemo, useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";
import { useSearchParams } from "@shared/navigation";

import { Grid } from "@mui/material";
import { toast } from "sonner";
import { FormHelperText } from "@mui/material";

import { GembaWalkObserversService, UsersService } from "@services";
import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import SelectDefault from "@components/SelectDefault";
import { useCatalog, useGembaWalkZones } from "@hooks";
import { useFormFieldErrors } from "@hooks/useFieldErrors";
import { useLeaveConfirm } from "@hooks/useLeaveConfirm";
import { isEditRecordPending, useEditRecord } from "@hooks/useEditRecord";
import PageHeader from "@shared/components/PageHeader";
import FormContainer from "@shared/components/FormContainer";
import FormSection from "@shared/components/FormSection";
import FormActions from "@shared/components/FormActions";
import EditRecordState from "@shared/components/EditRecordState";
import formBones from "./gemba-walk-observers-form.bones.json";
import { markJustSaved, savedRecordIds } from "@shared/utils/justSaved";

const LIST_HREF = "/gemba-walk/observers";

interface Option {
  id: number;
  name: string;
}

// Esqueleto de la edición, medido de esta pantalla (pnpm bones).
const BONES = { name: "gemba-walk-observers-form", data: formBones };

const GembaWalkObserversFormPage = () => {
  const [form, setForm] = useState<{
    manufacturingPlantId: string;
    gembaWalkZoneId: string;
    userIds: string[];
  }>({
    manufacturingPlantId: "",
    gembaWalkZoneId: "",
    userIds: [],
  });

  const router = useRouter();
  const searchParams = useSearchParams();
  const idCurrent = Number(searchParams.get("id") || 0);

  // Cada error se quita al cambiar su campo; los demás siguen marcados.
  const { failAll, failFromApi, errorOf } = useFormFieldErrors(form);
  // Con una sola planta se elige sola: al crear no cuenta como captura.
  const leave = useLeaveConfirm(form, {
    isEditing: !!idCurrent,
    ignoreOnCreate: ["manufacturingPlantId"],
  });

  const record = useEditRecord(
    "gemba-walk-observers",
    idCurrent,
    GembaWalkObserversService.findOne,
    (data) => {
      const loaded = {
        manufacturingPlantId: `${data.manufacturingPlant?.id || ""}`,
        gembaWalkZoneId: `${data.gembaWalkZone?.id || ""}`,
        userIds: data.user ? [`${data.user.id}`] : [],
      };
      setForm(loaded);
      leave.markPristine(loaded);
    },
  );

  // Alta: varios usuarios a la vez; edición: uno solo.
  const createMutation = useMutation({
    mutationFn: GembaWalkObserversService.create,
    onSuccess: (data) => {
      toast.success(
        data.length === 1
          ? "Observador creado correctamente"
          : `${data.length} observadores creados correctamente`,
      );
      // La lista los enfatiza al volver (change blindness).
      markJustSaved(LIST_HREF, savedRecordIds(data), "created");
      router.push(LIST_HREF);
    },
    onError: (error) => failFromApi(error),
  });
  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof GembaWalkObserversService.update>[1]) =>
      GembaWalkObserversService.update(idCurrent, payload),
    onSuccess: () => {
      toast.success("Observador actualizado correctamente");
      markJustSaved(LIST_HREF, idCurrent, "updated");
      router.push(LIST_HREF);
    },
    onError: (error) => failFromApi(error),
  });

  const save = () => {
    const manufacturingPlantId = Number(form.manufacturingPlantId);
    const gembaWalkZoneId = Number(form.gembaWalkZoneId);
    const userIds = form.userIds.map(Number);

    // Todo lo que falta, en el orden de la pantalla (antes "Guardar" se
    // deshabilitaba y las listas aparecían en rojo desde que se abría).
    if (
      failAll({
        manufacturingPlantId: !manufacturingPlantId ? "Selecciona la planta." : undefined,
        gembaWalkZoneId: !gembaWalkZoneId ? "Selecciona la zona." : undefined,
        userIds: !userIds.length
          ? idCurrent
            ? "Selecciona el usuario."
            : "Selecciona al menos un usuario."
          : undefined,
      })
    ) {
      return;
    }

    if (!idCurrent) {
      createMutation.mutate({ manufacturingPlantId, gembaWalkZoneId, userIds });
    } else {
      updateMutation.mutate({
        manufacturingPlantId,
        gembaWalkZoneId,
        userId: userIds[0],
      });
    }
  };

  // Zonas y usuarios de la planta elegida (caché compartida).
  const { manufacturingPlantId } = form;
  const { data: gembaWalkZones } = useGembaWalkZones(
    { manufacturingPlantId },
    { enabled: !!manufacturingPlantId },
  );
  const { data: plantUsers } = useCatalog(
    "users",
    () => UsersService.findAll({ manufacturingPlantId }),
    { enabled: !!manufacturingPlantId, params: { manufacturingPlantId } },
  );

  const zones = useMemo<Option[]>(
    () =>
      manufacturingPlantId && gembaWalkZones
        ? gembaWalkZones.map((zone) => ({
            id: zone.id,
            name: `${zone.nameZone} - ${zone.nameLocation}`,
          }))
        : [],
    [manufacturingPlantId, gembaWalkZones],
  );
  const users = useMemo<Option[]>(
    () =>
      manufacturingPlantId && plantUsers
        ? plantUsers.map((user) => ({
            id: user.id,
            name: `${user.name} - ${user.email}`,
          }))
        : [],
    [manufacturingPlantId, plantUsers],
  );

  const title = idCurrent ? "Editar observador" : "Nuevo observador";

  if (isEditRecordPending(record.status)) {
    return (
      <EditRecordState
        bones={BONES}
        status={record.status}
        onRetry={record.retry}
        title={title}
        notFoundTitle="Observador no encontrado"
        listHref={LIST_HREF}
      />
    );
  }

  return (
    <FormContainer bones={BONES}>
      <PageHeader title={title} breadcrumbs onNavigate={leave.go} />
      <FormSection title="Recorrido" description="Planta y zona del recorrido que van a observar.">
        <SelectManufacturingPlantsOwn
          size={{ xs: 12, sm: 6 }}
          value={form.manufacturingPlantId}
          onChange={(e) =>
            setForm((prev) =>
              prev.manufacturingPlantId === e.target.value
                ? prev
                : {
                    manufacturingPlantId: e.target.value,
                    gembaWalkZoneId: "",
                    userIds: [],
                  },
            )
          }
          error={errorOf("manufacturingPlantId")}
        />
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectDefault
            data={zones}
            label="Zona"
            value={form.gembaWalkZoneId}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                gembaWalkZoneId: e.target.value,
              }))
            }
            disabled={!form.manufacturingPlantId}
          />
          {errorOf("gembaWalkZoneId") && (
            <FormHelperText data-error-for="gembaWalkZoneId" error>
              {errorOf("gembaWalkZoneId")}
            </FormHelperText>
          )}
        </Grid>
      </FormSection>
      <FormSection
        title={idCurrent ? "Observador" : "Observadores"}
        description={
          idCurrent
            ? "Usuario que hace el recorrido en la zona."
            : "Usuarios que hacen el recorrido en la zona."
        }
      >
        <Grid size={{ xs: 12 }}>
          {idCurrent ? (
            <SelectDefault
              data={users}
              label="Usuario"
              value={form.userIds[0] || ""}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  userIds: e.target.value ? [e.target.value] : [],
                }))
              }
              disabled={!form.manufacturingPlantId}
            />
          ) : (
            <SelectDefault
              multiple
              data={users}
              label="Usuarios"
              value={form.userIds}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  userIds: e.target.value,
                }))
              }
              disabled={!form.manufacturingPlantId}
            />
          )}
          {errorOf("userIds") && (
            <FormHelperText data-error-for="userIds" error>
              {errorOf("userIds")}
            </FormHelperText>
          )}
        </Grid>
      </FormSection>
      <FormActions
        saveActionName="Guardar observadores"
        onCancel={() => leave.go(LIST_HREF)}
        onSave={save}
        isSaving={createMutation.isPending || updateMutation.isPending}
      />
      {leave.confirmDialog}
    </FormContainer>
  );
};

export default GembaWalkObserversFormPage;

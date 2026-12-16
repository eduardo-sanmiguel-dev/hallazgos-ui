import { proposedPlantId } from "@shared/utils/lastPlant";
import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import { useMemo, useState } from "react";

import { useMutation, useQuery } from "@tanstack/react-query";

import { useRouter } from "@shared/navigation";

import ClearIcon from "@mui/icons-material/Clear";
import { TextField } from "@mui/material";
import { Button } from "@mui/material";
import { FormHelperText } from "@mui/material";
import PageHeader from "@shared/components/PageHeader";
import { Box } from "@mui/material";
import { Grid } from "@mui/material";
import FormSection from "@shared/components/FormSection";
import FormActions from "@shared/components/FormActions";
import { v4 as uuidv4 } from "uuid";

import { EvidencesService, UsersService } from "@services";
import { useUserSessionStore } from "@store";
import { EMPTY_CATALOG, useMainTypes, useProcesses, useUploadProgress, useZones } from "@hooks";
import { useFieldErrors } from "@hooks/useFieldErrors";
import ImageORCamera from "@shared/components/ImageORCamera";
import DraftNotice from "@shared/components/DraftNotice";
import { useFormDraft } from "@hooks/useFormDraft";
import { dataURLtoFile } from "@shared/utils";
import { endings, showEnding } from "@shared/utils/endings";
import SelectDefault from "@components/SelectDefault";
import { SecondaryType, User } from "@interfaces";
import { formatDayLabel, priorityOptions } from "@routes/hallazgos/_constants/priorityOptions";
import {
  activeSecondaryTypes,
  requiresPhotoEvidence,
} from "@routes/hallazgos/_constants/mainTypes";
import { readLastLocation, saveLastLocation } from "@routes/hallazgos/_constants/lastLocation";
import { markJustSaved } from "@shared/utils/justSaved";

import "./form.css";

// Opción del selector de supervisor (GET /users/supervisors con zona).
type ZoneSupervisor = Pick<User, "id" | "name" | "email">;

type EvidenceField =
  | "manufacturingPlantId"
  | "typeHallazgo"
  | "secondaryType"
  | "zone"
  | "process"
  | "supervisor"
  | "description"
  | "priorityDays"
  | "photo";

// Campos del formulario; también es lo que se guarda en el borrador local
// (la foto va aparte). Un solo objeto: un campo nuevo no se puede olvidar en
// el borrador, al recuperarlo ni al limpiar.
interface EvidenceDraftFields {
  manufacturingPlantId: string;
  typeHallazgo: string;
  secondaryType: string;
  zone: string;
  process: string;
  supervisor: string;
  description: string;
  priorityDays: string;
}

// Lo capturado (la planta y el lugar son propuesta y se conservan al limpiar).
const EMPTY_CAPTURE = {
  typeHallazgo: "",
  secondaryType: "",
  process: "",
  supervisor: "",
  description: "",
  priorityDays: "",
} satisfies Partial<EvidenceDraftFields>;

// Campos del API con otro nombre en el formulario (type es el tipo).
const EVIDENCE_API_FIELDS = { type: "secondaryType", file: "photo" };

// Arreglo vacío estable (sin lugar o mientras cargan los supervisores).
const EMPTY_SUPERVISORS: ZoneSupervisor[] = [];

/** Mensaje de error bajo un select (lo encuentra useFieldErrors para el foco). */
const FieldError = ({ field, message }: { field: string; message?: string }) =>
  message ? (
    <FormHelperText data-error-for={field} error>
      {message}
    </FormHelperText>
  ) : null;

export default function HallazgosFormPage() {
  const manufacturingPlants = useUserSessionStore((state) => state.manufacturingPlants);
  const userId = useUserSessionStore((state) => state.id);
  const [lastLocation] = useState(() => (userId ? readLastLocation(userId) : null));
  const [fields, setFields] = useState<EvidenceDraftFields>(() => {
    const preferred = proposedPlantId(manufacturingPlants, userId);
    const fromLastLocation =
      lastLocation &&
      manufacturingPlants.some(({ id }) => String(id) === lastLocation.manufacturingPlantId)
        ? lastLocation.manufacturingPlantId
        : "";
    return { ...EMPTY_CAPTURE, manufacturingPlantId: preferred || fromLastLocation, zone: "" };
  });
  const setField = <K extends keyof EvidenceDraftFields>(key: K, value: EvidenceDraftFields[K]) =>
    setFields((current) => ({ ...current, [key]: value }));
  const {
    manufacturingPlantId,
    typeHallazgo,
    secondaryType,
    zone,
    process,
    supervisor,
    description,
    priorityDays,
  } = fields;
  // La foto va aparte: no se guarda como texto en el borrador.
  const [image, setImage] = useState<string>("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);

  // Con señal lenta, "Cargando…" en su campo mientras llega el catálogo
  // (antes la lista se veía vacía), como en ICS y CIAEL.
  const mainTypesQuery = useMainTypes();
  const zonesQuery = useZones();
  const mainTypes = mainTypesQuery.data ?? EMPTY_CATALOG;
  const secondaryTypes: SecondaryType[] = activeSecondaryTypes(
    mainTypes.find((data) => data.id === Number(typeHallazgo))?.secondaryTypes ?? EMPTY_CATALOG,
  );
  const zones = zonesQuery.data ?? EMPTY_CATALOG;
  const processesQuery = useProcesses();
  const processes = processesQuery.data ?? EMPTY_CATALOG;

  const router = useRouter();
  const upload = useUploadProgress();

  // La clasificación decide si la foto es obligatoria. Se calcula (antes era
  // un estado que se actualizaba al elegir) para que también aplique al
  // recuperar un borrador.
  const isUnsafeBehavior = useMemo(
    () =>
      !!typeHallazgo &&
      !requiresPhotoEvidence(mainTypes.find((data) => data.id === Number(typeHallazgo))),
    [typeHallazgo, mainTypes],
  );

  // Borrador local (C3): lo capturado y la foto quedan en el dispositivo
  // hasta enviarse; la planta y el lugar propuestos no cuentan como captura.
  const draft = useFormDraft<EvidenceDraftFields>({
    form: "nuevo-hallazgo",
    content: { fields, photo: attachedFile },
    hasContent: ({ fields, photo }) =>
      !!photo ||
      [
        fields.typeHallazgo,
        fields.secondaryType,
        fields.process,
        fields.supervisor,
        fields.description.trim(),
        fields.priorityDays,
      ].some(Boolean),
    onRestore: ({ fields: restored, photo }) => {
      // El lugar recuperado gana al último usado.
      setLastZoneRestored(true);
      setFields(restored);
      setImage("");
      setAttachedFile(photo);
    },
  });
  const isLocked = !!draft.lock;
  // Los errores aparecen al intentar guardar, no desde que se abre (A5).
  const { fail, failFromApi, errorOf, fieldProps } = useFieldErrors<EvidenceField>(
    fields,
    image,
    attachedFile,
  );

  // El catálogo puede llegar después del formulario; restaurar el lugar una vez.
  const [lastZoneRestored, setLastZoneRestored] = useState(false);
  if (!lastZoneRestored && userId && manufacturingPlantId && zones.length) {
    setLastZoneRestored(true);
    if (
      lastLocation?.manufacturingPlantId === manufacturingPlantId &&
      zones.some(
        (data) =>
          String(data.id) === lastLocation.zoneId &&
          data.manufacturingPlant.id === Number(manufacturingPlantId),
      )
    ) {
      setField("zone", lastLocation.zoneId);
    }
  }

  // Supervisores del lugar elegido, pedidos a la API al elegirlo.
  const hasZone = !!manufacturingPlantId && !!zone;
  const supervisorsQuery = useQuery({
    queryKey: ["users", "zone-supervisors", { manufacturingPlantId, zoneId: zone }],
    queryFn: () => UsersService.findZoneSupervisors({ manufacturingPlantId, zoneId: zone }),
    enabled: hasZone,
  });
  const supervisorsCurrent: ZoneSupervisor[] =
    (hasZone && supervisorsQuery.data) || EMPTY_SUPERVISORS;
  const supervisorsStatus: "idle" | "loading" | "error" = !hasZone
    ? "idle"
    : supervisorsQuery.isError
      ? "error"
      : supervisorsQuery.isFetching
        ? "loading"
        : "idle";

  // Si el supervisor ya elegido no es de este lugar, se quita (antes quedaba
  // seleccionado y la API rechazaba el hallazgo al guardar).
  const supervisorsList = supervisorsQuery.data;
  const supervisorsFailed = supervisorsQuery.isError;
  const [supervisorsSource, setSupervisorsSource] = useState({
    hasZone,
    list: supervisorsList,
    failed: supervisorsFailed,
  });
  if (
    supervisorsSource.hasZone !== hasZone ||
    supervisorsSource.list !== supervisorsList ||
    supervisorsSource.failed !== supervisorsFailed
  ) {
    setSupervisorsSource({ hasZone, list: supervisorsList, failed: supervisorsFailed });
    if (
      !hasZone ||
      supervisorsFailed ||
      (supervisorsList && !supervisorsList.some(({ id }) => String(id) === supervisor))
    )
      setField("supervisor", "");
  }

  const currentDescription = useMemo(() => description.trim(), [description]);

  // Primer campo que falta, en el orden del formulario; null si está
  // completo. Mismas reglas que antes deshabilitaban el botón.
  const firstMissing = (): [EvidenceField, string] | null => {
    if (!manufacturingPlantId) return ["manufacturingPlantId", "Selecciona la planta."];
    if (!typeHallazgo) return ["typeHallazgo", "Selecciona el hallazgo."];
    if (mainTypesQuery.isPending)
      return ["typeHallazgo", "Espera a que termine de cargar el catálogo."];
    if (!mainTypes.some((item) => String(item.id) === typeHallazgo && item.isActive !== false))
      return ["typeHallazgo", "El hallazgo seleccionado ya no está disponible. Selecciona otro."];
    if (!secondaryType) return ["secondaryType", "Selecciona el tipo."];
    if (!secondaryTypes.some((item) => String(item.id) === secondaryType))
      return ["secondaryType", "El tipo seleccionado ya no está disponible. Selecciona otro."];
    if (!zone) return ["zone", "Selecciona el lugar."];
    if (zonesQuery.isPending) return ["zone", "Espera a que termine de cargar el catálogo."];
    if (
      !zones.some(
        (item) =>
          String(item.id) === zone && String(item.manufacturingPlant.id) === manufacturingPlantId,
      )
    )
      return [
        "zone",
        "El lugar seleccionado ya no está disponible en esta planta. Selecciona otro.",
      ];
    if (!process) return ["process", "Selecciona el proceso."];
    if (processesQuery.isPending) return ["process", "Espera a que termine de cargar el catálogo."];
    if (
      !processes.some(
        (item) =>
          String(item.id) === process &&
          item.isActive !== false &&
          String(item.manufacturingPlant.id) === manufacturingPlantId,
      )
    )
      return [
        "process",
        "El proceso seleccionado ya no está disponible en esta planta. Selecciona otro.",
      ];
    if (!supervisor) return ["supervisor", "Selecciona el supervisor."];
    if (!currentDescription) return ["description", "Describe lo que observaste."];
    // Si la clasificación exige foto, se valida que haya imagen o adjunto.
    if (!isUnsafeBehavior && !image && !attachedFile)
      return ["photo", "Agrega una foto de la evidencia."];
    return null;
  };

  const saveEvidence = () => {
    const missing = firstMissing();
    if (missing) {
      fail(...missing);
      return;
    }
    void send();
  };

  const createMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      // Antes de enviar queda como envío pendiente en el borrador, con su
      // clave: si se pierde la señal o se cierra la app, reenviarlo no
      // duplica.
      await draft.markSending();
      // Sin conexión o tiempo agotado: el aviso trae "Reintentar" y la foto
      // y los datos siguen aquí; la misma clave evita un hallazgo duplicado.
      return EvidencesService.create(formData, {
        onUploadProgress: upload.onUploadProgress,
        idempotencyKey: draft.key(),
      });
    },
    onSuccess: async ({ data, replayed }) => {
      await draft.settle();
      if (userId) {
        saveLastLocation(userId, { manufacturingPlantId, zoneId: zone });
      }
      const plant = manufacturingPlants.find(({ id }) => String(id) === manufacturingPlantId);
      showEnding(endings.evidenceCreated(data.id, plant?.name, replayed));
      // La lista lo enfatiza al llegar (también si ya se había guardado).
      markJustSaved("/hallazgos", data.id, "created");
      router.push("/hallazgos");
    },
    onError: async (error) => {
      await draft.settle(error);
      failFromApi(error, EVIDENCE_API_FIELDS);
    },
    onSettled: () => upload.reset(),
  });
  const isLoading = createMutation.isPending;

  // También es "Reintentar envío" de un borrador en solo lectura: mismos
  // datos y misma clave.
  const send = async () => {
    const formData = new FormData();

    formData.append("manufacturingPlantId", manufacturingPlantId);
    formData.append("typeHallazgo", typeHallazgo);
    formData.append("type", secondaryType);
    formData.append("zone", zone);
    formData.append("process", process);
    formData.append("description", currentDescription);

    if (priorityDays) {
      formData.append("priorityDays", priorityDays);
    }

    if (supervisor) {
      formData.append("supervisor", supervisor);
    }

    const uuid = uuidv4();

    if (image) {
      formData.append("file", dataURLtoFile(image, `${uuid}-evidence.png`));
    } else if (attachedFile) {
      const extension = attachedFile.name.split(".").pop();

      const nameWithUuid = `${uuid}-evidence.${extension}`;

      formData.append("file", attachedFile, nameWithUuid);
    }

    createMutation.mutate(formData);
  };

  // Descartar el borrador. Si estaba en solo lectura, se limpia lo capturado
  // (la planta y el lugar se quedan como propuesta).
  const discardDraft = async () => {
    if (!(await draft.discard())) return;
    setFields((current) => ({ ...current, ...EMPTY_CAPTURE }));
    setImage("");
    setAttachedFile(null);
  };

  // La clasificación decide si la foto es obligatoria (se dice en la sección).
  const photoHint = !typeHallazgo
    ? "Una foto de lo que observaste."
    : isUnsafeBehavior
      ? "Opcional para esta clasificación."
      : "Obligatoria para esta clasificación.";

  // Secciones en el orden en que se captura en campo: dónde, qué, la foto y
  // quién da seguimiento. Ancho máximo en escritorio: los campos no se
  // estiran a toda la pantalla.
  return (
    <Box sx={{ maxWidth: 960, mx: "auto" }}>
      <PageHeader title="Nuevo hallazgo" />
      {(draft.offer || draft.lock) && (
        <Box sx={{ mb: 3 }}>
          <DraftNotice
            offer={draft.offer}
            lock={draft.lock}
            onRestore={draft.restore}
            onDiscard={discardDraft}
            onRetry={send}
            isSending={isLoading}
          />
        </Box>
      )}

      <FormSection title="Ubicación" description="Dónde se observó.">
        <Grid size={{ xs: 12, sm: 4 }}>
          <SelectManufacturingPlantsOwn
            embedded
            label="Planta"
            value={manufacturingPlantId}
            onChange={(e) => setField("manufacturingPlantId", e.target.value)}
            disabled={isLocked}
          />
          <FieldError field="manufacturingPlantId" message={errorOf("manufacturingPlantId")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <SelectDefault
            data={zones.filter(
              (data) => data.manufacturingPlant.id === Number(manufacturingPlantId),
            )}
            label="Lugar"
            loading={zonesQuery.isLoading}
            value={zone}
            onChange={(e) => setField("zone", e.target.value)}
            helperText={!manufacturingPlantId ? "Seleccione una planta" : ""}
            disabled={isLocked}
          />
          <FieldError field="zone" message={errorOf("zone")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <SelectDefault
            data={processes.filter(
              (data) => data.manufacturingPlant.id === Number(manufacturingPlantId),
            )}
            label="Proceso"
            value={process}
            onChange={(e) => setField("process", e.target.value)}
            helperText={!manufacturingPlantId ? "Seleccione una planta" : ""}
            disabled={isLocked}
          />
          <FieldError field="process" message={errorOf("process")} />
        </Grid>
      </FormSection>

      <FormSection title="Lo que se observó" description="Clasifica el hallazgo y descríbelo.">
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectDefault
            data={mainTypes}
            label="Hallazgo"
            loading={mainTypesQuery.isLoading}
            value={typeHallazgo}
            onChange={({ target: { value } }) =>
              setFields((current) => ({ ...current, typeHallazgo: value, secondaryType: "" }))
            }
            disabled={isLocked}
          />
          <FieldError field="typeHallazgo" message={errorOf("typeHallazgo")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectDefault
            data={secondaryTypes}
            label="Tipo"
            value={secondaryType}
            onChange={(e) => setField("secondaryType", e.target.value)}
            helperText={!typeHallazgo ? "Seleccione un hallazgo" : ""}
            disabled={isLocked}
          />
          <FieldError field="secondaryType" message={errorOf("secondaryType")} />
        </Grid>
        <Grid size={12}>
          {/* Con contorno, como el resto de los campos (M8). */}
          <TextField
            {...fieldProps("description")}
            multiline
            minRows={4}
            fullWidth
            value={description}
            onChange={(e) => setField("description", e.target.value)}
            label="Describe lo que observaste"
            disabled={isLocked}
            slotProps={{ input: { readOnly: isLocked } }}
            helperText={errorOf("description") ?? "Qué viste, dónde y por qué es un riesgo."}
          />
        </Grid>
      </FormSection>

      <FormSection title="Evidencia" description={photoHint}>
        <Grid size={12}>
          <ImageORCamera
            setImage={setImage}
            image={image}
            setAttachedFile={setAttachedFile}
            attachedFile={attachedFile}
            uploadProgress={upload.progress}
            savingLabel="Guardando hallazgo y avisando por correo…"
            readOnly={isLocked}
          />
          <FieldError field="photo" message={errorOf("photo")} />
        </Grid>
      </FormSection>

      <FormSection title="Seguimiento" description="Quién da seguimiento y en cuánto tiempo.">
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectDefault
            data={supervisorsCurrent}
            label="Supervisor"
            value={supervisor}
            onChange={(e) => setField("supervisor", e.target.value)}
            helperText={!manufacturingPlantId || !zone ? "Seleccione una planta y lugar" : ""}
            loading={supervisorsStatus === "loading"}
            attention={
              supervisorsStatus === "error"
                ? "No se pudieron cargar los supervisores; vuelva a elegir el lugar"
                : supervisorsStatus === "idle" && !supervisorsCurrent.length
                  ? "Este lugar no tiene supervisores asignados"
                  : undefined
            }
            disabled={isLocked}
          />
          <FieldError field="supervisor" message={errorOf("supervisor")} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <SelectDefault
            data={priorityOptions.map((item) => ({
              id: item.days,
              name: `${item.name} (${formatDayLabel(item.days)})`,
            }))}
            label="Prioridad (opcional)"
            value={priorityDays}
            onChange={(e) => setField("priorityDays", e.target.value)}
            isFilter={true}
            disabled={isLocked}
          />
        </Grid>
      </FormSection>

      {/* Con un envío pendiente, las acciones son las del aviso. */}
      {isLocked ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <Button
            variant="outlined"
            startIcon={<ClearIcon />}
            onClick={() => router.push("/hallazgos")}
            disabled={isLoading}
          >
            Cancelar
          </Button>
        </Box>
      ) : (
        <FormActions
          saveLabel="Crear hallazgo"
          onCancel={() => router.push("/hallazgos")}
          onSave={saveEvidence}
          isSaving={isLoading}
          saveActionName="Crear hallazgo"
        />
      )}
    </Box>
  );
}

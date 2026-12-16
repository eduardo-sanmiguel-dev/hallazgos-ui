import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useRouter, useSearchParams } from "@shared/navigation";

import Grid from "@mui/material/Grid";
import Button from "@mui/material/Button";
import CloseIcon from "@mui/icons-material/Close";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import FormHelperText from "@mui/material/FormHelperText";
import Typography from "@mui/material/Typography";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import { alpha, useTheme } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { esES } from "@mui/x-date-pickers/locales";
import { toast } from "sonner";
import { endings, showEnding } from "@shared/utils/endings";
import dayjs from "@shared/libs/dayjs";
import "dayjs/locale/es";

import SelectManufacturingPlantsOwn from "@components/SelectManufacturingPlantsOwn";
import PageHeader from "@shared/components/PageHeader";
import DetailSection from "@shared/components/DetailSection";
import StatusChip from "@shared/components/StatusChip";
import { confirmByVibration, emphasize } from "@shared/utils/emphasize";
import FormActions from "@shared/components/FormActions";
import DraftNotice from "@shared/components/DraftNotice";
import { useConfirmDialog } from "@shared/components/ConfirmDialog";
import { useFieldErrors } from "@hooks/useFieldErrors";
import { useFormDraft } from "@hooks/useFormDraft";
import { isEditRecordPending, useEditRecord } from "@hooks/useEditRecord";
import EditRecordState from "@shared/components/EditRecordState";
import { EmergencyTeamsService, ExtinguisherInspectionsService, parseApiError } from "@services";
import { EvaluationValues } from "@interfaces";

import { ExtinguisherInspection, ExtinguisherInspectionEvaluation } from "@interfaces";
import {
  DUPLICATE_EVALUATION_TOAST_ID,
  EvaluationNoveltyRecord,
  GroupedConceptKey,
  GroupedConceptStatus,
  LocalEvaluation,
  evaluationApiErrors,
  evaluationElementId,
  getDefaultEvaluationFromEmergencyTeam,
  groupedConceptFields,
  inspectionApiField,
  noveltyCounts,
  parseQrToEmergencyTeamId,
} from "./_lib/evaluation";
import { QR_SCAN_INTERVAL_MS, QrReader, createQrReader } from "./_lib/qrReader";
import {
  InspectionFormState,
  buildInspectionDraftFields,
  discardLockedInspectionForm,
  hasInspectionDraftContent,
  inspectionDraftForm,
  mergeRestoredInspectionDraft,
} from "./_lib/inspectionDraft";
import { EvaluationCard } from "./_components/EvaluationCard";
import { EvaluationSummary } from "./_components/EvaluationSummary";
import { CAMERA_PROMPT_HINT, cameraPermissionState } from "@shared/utils/cameraPermission";
import { markJustSaved, savedRecordIds } from "@shared/utils/justSaved";
import { scrollBehavior } from "@shared/utils/pageEnter";

const SAVED_EVALUATIONS_ID = "evaluaciones-registradas";

/** Aviso para el error de getUserMedia (permiso, sin cámara, en uso). */
const cameraErrorMessage = (error: unknown) => {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Permiso de cámara denegado. Habilítelo en la configuración del navegador.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No se encontró ninguna cámara conectada.";
  }
  if (name === "NotReadableError") {
    return "La cámara está en uso por otra aplicación. Ciérrela e intente de nuevo.";
  }
  return "No se pudo acceder a la cámara. Verifique permisos del navegador.";
};

const ExtinguisherInspectionFormPage = () => {
  const today = dayjs().startOf("day");

  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);
  const [scannerError, setScannerError] = useState<string>("");
  // El navegador está pidiendo el permiso de la cámara por primera vez.
  const [cameraPrompt, setCameraPrompt] = useState(false);

  const [form, setForm] = useState({
    manufacturingPlantId: "",
    evaluations: [] as LocalEvaluation[],
  });

  // Evaluaciones abiertas (tarjeta completa); las demás, en resumen. Al
  // escanear queda abierta solo la nueva. Las registradas antes (al agregar
  // a una inspección) van además en un grupo plegado.
  const [expandedUids, setExpandedUids] = useState<string[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  // Evaluación que se lleva a la vista después del render que la muestra.
  const scrollTargetRef = useRef<string | null>(null);
  // La recién escaneada, además, se enfatiza al llegar a la vista: en planta
  // (ruido, guantes, prisa) el aviso de la orilla se pierde.
  const emphasisTargetRef = useRef<string | null>(null);
  const theme = useTheme();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef<boolean>(false);
  const scanSessionRef = useRef<number>(0);
  const lastScannedValueRef = useRef<string>("");
  const lastScannedAtRef = useRef<number>(0);
  const evaluationsRef = useRef<LocalEvaluation[]>([]);

  const router = useRouter();
  const searchParams = useSearchParams();
  // Errores junto al campo al intentar guardar (como en el resto de los
  // formularios); se quitan al cambiar el dato.
  const { fail, failFromApi, errorOf } = useFieldErrors<"manufacturingPlantId" | "evaluations">(
    form.manufacturingPlantId,
    form.evaluations,
  );
  // Errores del API de cada evaluación (evaluations.N.campo), en su tarjeta.
  // Se quitan en cuanto cambian las evaluaciones.
  const [evaluationErrors, setEvaluationErrors] = useState<{
    byIndex: Record<number, string[]>;
    evaluations: LocalEvaluation[];
  } | null>(null);
  const evaluationErrorsOf = (index: number) =>
    evaluationErrors?.evaluations === form.evaluations
      ? evaluationErrors.byIndex[index]
      : undefined;

  const mapEvaluationToLocal = (
    evaluation: ExtinguisherInspectionEvaluation,
    index: number,
  ): LocalEvaluation => {
    const noveltyRecords = groupedConceptFields
      .filter(
        (field) =>
          evaluation[field.key] === EvaluationValues.NC ||
          evaluation[field.key] === EvaluationValues.NA,
      )
      .map((field) => ({
        conceptKey: field.key,
        status: evaluation[field.key] as GroupedConceptStatus,
      }));

    return {
      // Con el índice: la llave no se repite aunque el API mande ids repetidos.
      uid: `saved-${evaluation.id}-${index}`,
      saved: true,
      emergencyTeamId: evaluation.id,
      location: evaluation.location,
      extinguisherNumber: String(evaluation.extinguisherNumber),
      typeOfExtinguisher: evaluation.typeOfExtinguisher,
      capacity: String(evaluation.capacity),
      pressureManometer: evaluation.pressureManometer,
      valve: evaluation.valve,
      hose: evaluation.hose,
      cylinder: evaluation.cylinder,
      barrette: evaluation.barrette,
      seal: evaluation.seal,
      cornet: evaluation.cornet,
      access: evaluation.access,
      support: evaluation.support,
      signaling: evaluation.signaling,
      noveltyRecords,
      nextRechargeDate: evaluation.nextRechargeDate?.slice(0, 10) || "",
      maintenanceDate: evaluation.maintenanceDate?.slice(0, 10) || "",
      observations: evaluation.observations || "",
    };
  };

  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirmDialog();

  const cancel = () => {
    router.push("/extinguisher-inspection");
  };

  // Inspección que se edita (?id=): se agregan evaluaciones a las suyas. Se
  // calcula en el render (antes se copiaba a un estado con un efecto, que
  // agregaba un render al abrir).
  const idCurrent = Number(searchParams.get("id") || 0);
  const record = useEditRecord(
    "extinguisher-inspection",
    idCurrent,
    ExtinguisherInspectionsService.findOne,
    (inspection: ExtinguisherInspection) => {
      setForm({
        manufacturingPlantId: String(inspection.manufacturingPlant?.id || ""),
        evaluations: (inspection.evaluations || []).map(mapEvaluationToLocal),
      });
    },
  );
  const savedEvaluations = form.evaluations.filter((evaluation) => evaluation.saved);
  const draftFields = buildInspectionDraftFields(form, idCurrent);
  const draft = useFormDraft<InspectionFormState>({
    form: inspectionDraftForm(idCurrent, record.status === "ready"),
    content: { fields: draftFields, photo: null },
    hasContent: ({ fields }) => hasInspectionDraftContent(fields, idCurrent, savedEvaluations),
    onRestore: ({ fields }) =>
      setForm((prev) => mergeRestoredInspectionDraft(prev, fields, idCurrent)),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Parameters<typeof ExtinguisherInspectionsService.create>[0]) =>
      idCurrent
        ? ExtinguisherInspectionsService.update(idCurrent, payload)
        : ExtinguisherInspectionsService.create(payload, { idempotencyKey: draft.key() }),
    onSuccess: async (saved) => {
      await draft.settle();
      const [id] = savedRecordIds(saved, idCurrent);
      showEnding(endings.inspectionSaved(Number(id), form.evaluations.length, !idCurrent));
      // La lista la enfatiza al volver (change blindness).
      markJustSaved(
        "/extinguisher-inspection",
        savedRecordIds(saved, idCurrent),
        idCurrent ? "updated" : "created",
      );
      cancel();
    },
    // El aviso lo muestra el interceptor; aquí se marca dónde corregir.
    onError: (error) => {
      if (!idCurrent) void draft.settle(error);
      failFromApi(error, inspectionApiField);
      const byIndex = evaluationApiErrors(parseApiError(error).fieldErrors);
      setEvaluationErrors({ byIndex, evaluations: form.evaluations });
      const first = Object.keys(byIndex)[0];
      if (first !== undefined) scrollTargetRef.current = form.evaluations[Number(first)]?.uid;
    },
  });
  // La carga de la inspección la cubre EditRecordState; aquí, al guardar.
  const isLoading = saveMutation.isPending;

  const stopScanner = () => {
    scanningRef.current = false;
    // Invalidate any getUserMedia request still pending.
    scanSessionRef.current += 1;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const attachStreamToVideo = () => {
    const video = videoRef.current;
    const stream = streamRef.current;

    if (!video || !stream || video.srcObject === stream) {
      return;
    }

    video.srcObject = stream;
    video.play().catch(() => {
      // autoPlay will retry; ignore interrupted play() calls.
    });
  };

  // The Dialog mounts its content after the effect that requests the camera,
  // so attach the stream whenever the <video> element becomes available.
  const setVideoRef = (node: HTMLVideoElement | null) => {
    videoRef.current = node;
    attachStreamToVideo();
  };

  // Abre una evaluación (la nueva, la escaneada de nuevo o la que se toca) y
  // contrae las demás; si es de las registradas, abre también su grupo.
  const focusEvaluation = (uid: string, saved: boolean) => {
    setExpandedUids([uid]);
    if (saved) setShowSaved(true);
    scrollTargetRef.current = uid;
  };

  const expandEvaluation = (uid: string) => {
    setExpandedUids((prev) => [...prev, uid]);
  };

  const collapseEvaluation = (uid: string) => {
    setExpandedUids((prev) => prev.filter((expanded) => expanded !== uid));
  };

  // Lleva a la vista la evaluación pedida una vez que ya está en la página
  // (puede estar en el grupo plegado o contraída hasta este render).
  useEffect(() => {
    const uid = scrollTargetRef.current;
    if (!uid) return;
    scrollTargetRef.current = null;
    const element = document.getElementById(evaluationElementId(uid));
    element?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    if (element && emphasisTargetRef.current === uid) {
      emphasisTargetRef.current = null;
      emphasize(element, alpha(theme.palette.success.main, 0.28));
    }
  }, [expandedUids, form.evaluations, theme.palette.success.main]);

  // Fuera del try/catch de handleDetectedQr: React Compiler no optimiza
  // condicionales dentro de un try y dejaba sin optimizar todo el formulario.
  const addScannedTeam = async (emergencyTeamId: number) => {
    if (!form.manufacturingPlantId) {
      toast.error("Seleccione una planta antes de crear una evaluación");
      return;
    }

    // Lectura al escanear: se pide en ese momento (sin caché vieja).
    const emergencyTeam = await queryClient.fetchQuery({
      queryKey: ["emergency-teams", emergencyTeamId],
      queryFn: () => EmergencyTeamsService.findOne(emergencyTeamId),
      staleTime: 0,
    });

    if (Number(form.manufacturingPlantId) !== emergencyTeam.manufacturingPlant?.id) {
      toast.error("El equipo escaneado pertenece a una planta diferente a la seleccionada");
      return;
    }

    const emergencyTeamExtinguisherNumber = String(emergencyTeam.extinguisherNumber);

    // Las registradas antes traen el id de la evaluación, no el del equipo:
    // ahí cuenta el número de extintor.
    const existing = evaluationsRef.current.find(
      (evaluation) =>
        (!evaluation.saved && evaluation.emergencyTeamId === emergencyTeam.id) ||
        evaluation.extinguisherNumber === emergencyTeamExtinguisherNumber,
    );

    setIsScannerOpen(false);
    stopScanner();

    if (existing) {
      // Escanear uno ya evaluado lo abre: así se corrige una evaluación sin
      // buscarla en la lista.
      focusEvaluation(existing.uid, existing.saved);
      if (existing.saved) {
        toast.info(
          `El extintor ${existing.extinguisherNumber} ya está en esta inspección: se abrió para editarlo`,
          { id: DUPLICATE_EVALUATION_TOAST_ID },
        );
      } else {
        toast.error("Ese equipo ya fue agregado en las evaluaciones", {
          id: DUPLICATE_EVALUATION_TOAST_ID,
        });
      }
      return;
    }

    const evaluation = getDefaultEvaluationFromEmergencyTeam(emergencyTeam);
    setForm((prev) => ({
      ...prev,
      evaluations: [evaluation, ...prev.evaluations],
    }));
    focusEvaluation(evaluation.uid, false);
    emphasisTargetRef.current = evaluation.uid;
    confirmByVibration();
    toast.success(`Equipo #${emergencyTeam.id} agregado a la inspección`);
  };

  const handleDetectedQr = async (rawValue: string) => {
    const emergencyTeamId = parseQrToEmergencyTeamId(rawValue);

    if (!emergencyTeamId) {
      toast.error("El QR no contiene un ID válido");
      return;
    }

    try {
      await addScannedTeam(emergencyTeamId);
    } catch {
      // El error HTTP ya lo muestra axiosWrapper; evitamos duplicar el aviso.
    }
  };

  const openCamera = async (session: number) => {
    // El aviso lo pone openScanner (sin setState síncrono en el efecto).
    if (!navigator.mediaDevices?.getUserMedia) return;

    // Si todavía no hay permiso, se avisa para qué es mientras el navegador
    // lo pide.
    const permission = await cameraPermissionState();
    if (session !== scanSessionRef.current) return;
    setCameraPrompt(permission === "prompt");
    const stream = await navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      })
      .finally(() => setCameraPrompt(false));

    // The scanner was closed (or restarted) while waiting for the camera.
    if (session !== scanSessionRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    streamRef.current = stream;
    scanningRef.current = true;
    attachStreamToVideo();

    // Un error al leer un cuadro cuenta como "sin QR" (lo atrapa el lector).
    const readQr: QrReader = await createQrReader();

    // Un intento cada QR_SCAN_INTERVAL_MS (antes, cada cuadro de video).
    const scanFrame = async () => {
      if (!scanningRef.current || session !== scanSessionRef.current) {
        return;
      }

      const video = videoRef.current;
      const rawValue =
        video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          ? await readQr(video)
          : null;

      if (rawValue && scanningRef.current) {
        const normalizedValue = rawValue.trim();
        const now = Date.now();
        const isRepeatedScan =
          normalizedValue === lastScannedValueRef.current && now - lastScannedAtRef.current < 2000;

        if (!isRepeatedScan) {
          lastScannedValueRef.current = normalizedValue;
          lastScannedAtRef.current = now;
          try {
            await handleDetectedQr(rawValue);
            return;
          } catch {
            // Como un error del detector: se sigue escaneando.
          }
        }
      }

      setTimeout(scanFrame, QR_SCAN_INTERVAL_MS);
    };

    void scanFrame();
  };

  const startScanner = async () => {
    lastScannedValueRef.current = "";
    lastScannedAtRef.current = 0;

    const session = scanSessionRef.current;

    try {
      await openCamera(session);
    } catch (error) {
      // Cerrado (o reiniciado) mientras esperaba la cámara: sin aviso.
      if (session === scanSessionRef.current) setScannerError(cameraErrorMessage(error));
    }
  };

  const openScanner = () => {
    if (!form.manufacturingPlantId) {
      toast.error("Seleccione una planta antes de crear evaluación");
      return;
    }

    // Al abrir (evento) y no en el efecto que arranca la cámara.
    setScannerError(
      typeof navigator.mediaDevices?.getUserMedia === "function"
        ? ""
        : "El navegador no permite usar la cámara en este sitio. Use HTTPS o localhost.",
    );
    setIsScannerOpen(true);
  };

  const closeScanner = () => {
    setIsScannerOpen(false);
    stopScanner();
  };

  useEffect(() => {
    evaluationsRef.current = form.evaluations;
  }, [form.evaluations]);

  // Effect events: el escáner solo reacciona a abrir y cerrar, con las
  // funciones del render actual. Antes se desactivaba exhaustive-deps, y con
  // una regla desactivada React Compiler no optimizaba ninguna parte del
  // formulario (una tarjeta por extintor).
  const startScanning = useEffectEvent(() => {
    void startScanner();
  });
  const stopScanning = useEffectEvent(() => stopScanner());

  // startScanner solo cambia estado después de esperar la cámara (sistema
  // externo): el aviso de la regla no aplica.
  /* oxlint-disable react/set-state-in-effect */
  useEffect(() => {
    if (!isScannerOpen) {
      stopScanning();
      return;
    }

    startScanning();

    return () => stopScanning();
  }, [isScannerOpen]);
  /* oxlint-enable react/set-state-in-effect */

  const updateEvaluation = (
    uid: string,
    change: (evaluation: LocalEvaluation) => LocalEvaluation,
  ) => {
    setForm((prev) => ({
      ...prev,
      evaluations: prev.evaluations.map((evaluation) =>
        evaluation.uid === uid ? change(evaluation) : evaluation,
      ),
    }));
  };

  const removeEvaluation = (uid: string) => {
    setForm((prev) => ({
      ...prev,
      evaluations: prev.evaluations.filter((evaluation) => evaluation.uid !== uid),
    }));
  };

  const updateDate = (
    uid: string,
    field: "nextRechargeDate" | "maintenanceDate",
    value: string,
  ) => {
    updateEvaluation(uid, (evaluation) => ({ ...evaluation, [field]: value }));
  };

  const updateObservations = (uid: string, value: string) => {
    updateEvaluation(uid, (evaluation) => ({ ...evaluation, observations: value }));
  };

  // Estado de un concepto: C quita la novedad (se envía como C); NC o NA la
  // agrega o la cambia. Mismos datos que antes con "Agregar" y "Quitar".
  const setConceptStatus = (
    uid: string,
    conceptKey: GroupedConceptKey,
    status: EvaluationValues,
  ) => {
    updateEvaluation(uid, (evaluation) => {
      const others = evaluation.noveltyRecords.filter((record) => record.conceptKey !== conceptKey);
      const noveltyRecords: EvaluationNoveltyRecord[] =
        status === EvaluationValues.C
          ? others
          : [...others, { conceptKey, status: status as GroupedConceptStatus }];

      return { ...evaluation, noveltyRecords };
    });
  };

  const save = () => {
    if (!form.manufacturingPlantId) {
      fail("manufacturingPlantId", "Selecciona la planta.");
      return;
    }

    if (!form.evaluations.length) {
      fail("evaluations", "Agrega al menos una evaluación: escanea el QR del extintor.");
      return;
    }

    const duplicatedEmergencyTeamIds = new Set<number>();
    const duplicatedExtinguisherNumbers = new Set<string>();
    const emergencyTeamIds = new Set<number>();
    const extinguisherNumbers = new Set<string>();

    form.evaluations.forEach((evaluation) => {
      if (evaluation.emergencyTeamId > 0) {
        if (emergencyTeamIds.has(evaluation.emergencyTeamId)) {
          duplicatedEmergencyTeamIds.add(evaluation.emergencyTeamId);
        }
        emergencyTeamIds.add(evaluation.emergencyTeamId);
      }

      const extinguisherNumber = evaluation.extinguisherNumber.trim();
      if (extinguisherNumbers.has(extinguisherNumber)) {
        duplicatedExtinguisherNumbers.add(extinguisherNumber);
      }
      extinguisherNumbers.add(extinguisherNumber);
    });

    if (duplicatedEmergencyTeamIds.size > 0 || duplicatedExtinguisherNumbers.size > 0) {
      toast.error("No se pueden guardar evaluaciones con IDs o números de extintor repetidos");
      return;
    }

    const dateErrors: Record<number, string[]> = {};
    form.evaluations.forEach((evaluation, index) => {
      for (const [field, label] of [
        ["nextRechargeDate", "Próxima recarga"],
        ["maintenanceDate", "Mantenimiento"],
      ] as const) {
        const value = evaluation[field];
        const date = dayjs(value);
        const message = !value
          ? `${label}: elige una fecha.`
          : !date.isValid() || date.format("YYYY-MM-DD") !== value
            ? `${label}: fecha no válida.`
            : date.isBefore(today, "day")
              ? `${label}: la fecha no puede ser anterior a hoy.`
              : null;
        // Sin ??=: React Compiler no lo soporta.
        if (message) dateErrors[index] = [...(dateErrors[index] ?? []), message];
      }
    });
    if (Object.keys(dateErrors).length) {
      // Las tarjetas con errores se abren solas (ver renderEvaluation).
      setEvaluationErrors({ byIndex: dateErrors, evaluations: form.evaluations });
      scrollTargetRef.current = form.evaluations[Number(Object.keys(dateErrors)[0])].uid;
      return;
    }

    const payload = {
      manufacturingPlantId: Number(form.manufacturingPlantId),
      evaluations: form.evaluations.map((evaluation) => {
        const conceptStatuses = groupedConceptFields.reduce(
          (acc, field) => {
            acc[field.key] = EvaluationValues.C;
            return acc;
          },
          {} as Record<GroupedConceptKey, EvaluationValues>,
        );

        evaluation.noveltyRecords.forEach((record) => {
          conceptStatuses[record.conceptKey] = record.status;
        });

        return {
          location: evaluation.location.trim(),
          extinguisherNumber: evaluation.extinguisherNumber.trim(),
          typeOfExtinguisher: evaluation.typeOfExtinguisher,
          capacity: Number(evaluation.capacity),
          pressureManometer: conceptStatuses.pressureManometer,
          valve: conceptStatuses.valve,
          hose: conceptStatuses.hose,
          cylinder: conceptStatuses.cylinder,
          barrette: conceptStatuses.barrette,
          seal: conceptStatuses.seal,
          cornet: conceptStatuses.cornet,
          access: conceptStatuses.access,
          support: conceptStatuses.support,
          signaling: conceptStatuses.signaling,
          nextRechargeDate: evaluation.nextRechargeDate,
          maintenanceDate: evaluation.maintenanceDate,
          observations: evaluation.observations.trim() || undefined,
        };
      }),
    };

    if (idCurrent) {
      void draft.flush().then(() => saveMutation.mutate(payload));
      return;
    }
    void draft.markSending().then(() => saveMutation.mutate(payload));
  };

  const handlePlantChange = async (nextPlantId: string) => {
    if (nextPlantId === form.manufacturingPlantId) return;
    if (form.evaluations.length > 0) {
      const ok = await confirm({
        title: "¿Cambiar de planta?",
        description:
          "Al cambiar de planta se limpiarán las evaluaciones capturadas en este formulario.",
        confirmLabel: "Cambiar planta",
        cancelLabel: "Cancelar",
        tone: "danger",
      });
      if (!ok) return;
    }
    setForm((prev) => ({
      ...prev,
      manufacturingPlantId: nextPlantId,
      evaluations: [],
    }));
  };

  const handleDiscardDraft = () => {
    void draft.discard().then((wasLocked) => {
      if (wasLocked) {
        setForm((prev) => discardLockedInspectionForm(prev, idCurrent));
      }
    });
  };

  const evaluationsCount = form.evaluations.length;
  const nonCompliantCount = form.evaluations.reduce(
    (total, evaluation) => total + noveltyCounts(evaluation).nonCompliant,
    0,
  );

  // Nuevas (escaneadas ahora) arriba; registradas antes, en su grupo. El
  // índice es el del envío (los errores del API llegan por índice).
  const entries = form.evaluations.map((evaluation, index) => ({
    evaluation,
    errors: evaluationErrorsOf(index),
  }));
  const newEntries = entries.filter(({ evaluation }) => !evaluation.saved);
  const savedEntries = entries.filter(({ evaluation }) => evaluation.saved);
  // Un error en una registrada abre el grupo para que se vea.
  const savedOpen = showSaved || savedEntries.some(({ errors }) => !!errors?.length);
  const savedNonCompliant = savedEntries.reduce(
    (total, { evaluation }) => total + noveltyCounts(evaluation).nonCompliant,
    0,
  );

  // Abierta si se pidió o si tiene errores (no se puede contraer con errores).
  const renderEvaluation = ({ evaluation, errors }: (typeof entries)[number]) =>
    expandedUids.includes(evaluation.uid) || errors?.length ? (
      <EvaluationCard
        key={evaluation.uid}
        evaluation={evaluation}
        errors={errors}
        removeEvaluation={removeEvaluation}
        setConceptStatus={setConceptStatus}
        updateObservations={updateObservations}
        updateDate={updateDate}
        collapseEvaluation={errors?.length ? undefined : collapseEvaluation}
      />
    ) : (
      <EvaluationSummary
        key={evaluation.uid}
        evaluation={evaluation}
        expandEvaluation={expandEvaluation}
      />
    );

  // Inspección que se edita: esqueleto mientras llega (antes se veía el
  // formulario vacío) y aviso si no existe o no se pudo cargar.
  if (isEditRecordPending(record.status)) {
    return (
      <EditRecordState
        status={record.status}
        onRetry={record.retry}
        title="Agregar evaluaciones a la inspección"
        notFoundTitle="Inspección no encontrada"
        listHref="/extinguisher-inspection"
      />
    );
  }

  // Como el registro de Gemba Walk: datos de la inspección, extintores
  // escaneados (cada uno con su lista de verificación) y una barra fija con
  // el resumen y las acciones. Ancho máximo con el título alineado.
  // Un solo LocalizationProvider para los calendarios de todas las tarjetas
  // (antes, uno por tarjeta).
  return (
    <LocalizationProvider
      dateAdapter={AdapterDayjs}
      adapterLocale="es"
      localeText={esES.components.MuiLocalizationProvider.defaultProps.localeText}
    >
      <Box sx={{ maxWidth: 960, mx: "auto" }}>
        <PageHeader
          title={
            idCurrent ? "Agregar evaluaciones a la inspección" : "Nueva inspección de extintores"
          }
        />
        <Stack spacing={3}>
          {(draft.offer || draft.lock) && (
            <DraftNotice
              offer={draft.offer}
              lock={draft.lock}
              onRestore={draft.restore}
              onDiscard={handleDiscardDraft}
              onRetry={save}
              isSending={isLoading}
            />
          )}
          <DetailSection title="Inspección" description="Selecciona la planta de la inspección.">
            <Grid container spacing={2}>
              <SelectManufacturingPlantsOwn
                value={form.manufacturingPlantId}
                onChange={(e) => {
                  void handlePlantChange(e.target.value);
                }}
                error={errorOf("manufacturingPlantId")}
              />
            </Grid>
          </DetailSection>

          <DetailSection
            title="Extintores evaluados"
            description="Escanea el QR de cada extintor, selecciona sus fechas de recarga y mantenimiento y marca lo que no cumple."
            action={
              evaluationsCount > 0 && (
                <StatusChip
                  size="small"
                  tone="success"
                  variant="outlined"
                  label={`${evaluationsCount} ${evaluationsCount === 1 ? "extintor" : "extintores"}`}
                />
              )
            }
          >
            {/* M1: agregar va arriba de las evaluaciones; Guardar y Cancelar,
              al pie, como en el resto de los formularios. */}
            {newEntries.length === 0 ? (
              <Stack
                spacing={1.5}
                sx={(theme) => ({
                  alignItems: "center",
                  textAlign: "center",
                  p: { xs: 2, sm: 3 },
                  borderRadius: 2,
                  border: "2px dashed",
                  borderColor: errorOf("evaluations") ? "error.main" : "divider",
                  backgroundColor: alpha(theme.palette.text.primary, 0.03),
                })}
              >
                <QrCodeScannerIcon aria-hidden sx={{ fontSize: 40, color: "text.secondary" }} />
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {evaluationsCount === 0
                    ? "Aún no hay evaluaciones. Escanea el QR impreso en el extintor para agregarlo."
                    : "Escanea el QR del siguiente extintor para agregarlo a la inspección."}
                </Typography>
                <Button
                  variant="contained"
                  size="large"
                  startIcon={<QrCodeScannerIcon />}
                  onClick={openScanner}
                  sx={{ width: { xs: "100%", sm: "auto" } }}
                >
                  Agregar evaluación
                </Button>
                {errorOf("evaluations") && (
                  <FormHelperText data-error-for="evaluations" error>
                    {errorOf("evaluations")}
                  </FormHelperText>
                )}
              </Stack>
            ) : (
              <Stack spacing={1.5}>
                <Button
                  variant="contained"
                  startIcon={<QrCodeScannerIcon />}
                  onClick={openScanner}
                  sx={{ alignSelf: { xs: "stretch", sm: "flex-start" } }}
                >
                  Agregar evaluación
                </Button>
                {newEntries.map(renderEvaluation)}
              </Stack>
            )}

            {/* Al agregar a una inspección: lo ya registrado queda plegado
              (casi nunca se corrige); escanear uno de ellos lo abre. */}
            {savedEntries.length > 0 && (
              <Box sx={{ mt: 3 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center", justifyContent: "space-between" }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700 }}>
                      Registradas en esta inspección
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {savedEntries.length} {savedEntries.length === 1 ? "extintor" : "extintores"}{" "}
                      · {savedNonCompliant} {savedNonCompliant === 1 ? "no cumple" : "no cumplen"}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    endIcon={savedOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    aria-expanded={savedOpen}
                    aria-controls={SAVED_EVALUATIONS_ID}
                    data-dd-action-name="Ver evaluaciones registradas"
                    onClick={() => setShowSaved(!savedOpen)}
                    sx={{ flexShrink: 0 }}
                  >
                    {savedOpen ? "Ocultar" : `Ver (${savedEntries.length})`}
                  </Button>
                </Stack>
                {savedOpen && (
                  <Stack id={SAVED_EVALUATIONS_ID} spacing={1.5} sx={{ mt: 1.5 }}>
                    {savedEntries.map(renderEvaluation)}
                  </Stack>
                )}
              </Box>
            )}
          </DetailSection>
        </Stack>

        {/* Al pie y siempre a la vista: resumen y acciones. */}
        <Box sx={{ position: "sticky", bottom: 0, zIndex: 2, mt: 3 }}>
          <Paper
            elevation={3}
            sx={(theme) => ({
              p: 1.5,
              pb: "calc(12px + env(safe-area-inset-bottom))",
              borderTop: `2px solid ${theme.palette.primary.main}`,
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { sm: "center" },
              gap: 1.5,
            })}
          >
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              aria-live="polite"
              sx={{ flex: 1, alignItems: "center", flexWrap: "wrap" }}
            >
              <StatusChip
                size="small"
                tone={evaluationsCount ? "success" : "default"}
                label={`${evaluationsCount} ${evaluationsCount === 1 ? "extintor" : "extintores"}`}
              />
              {savedEntries.length > 0 && (
                <StatusChip
                  size="small"
                  tone={newEntries.length ? "info" : "default"}
                  label={`${newEntries.length} ${newEntries.length === 1 ? "nuevo" : "nuevos"}`}
                />
              )}
              <StatusChip
                size="small"
                tone={nonCompliantCount ? "error" : "default"}
                label={`${nonCompliantCount} ${nonCompliantCount === 1 ? "no cumple" : "no cumplen"}`}
              />
            </Stack>
            <FormActions
              onCancel={cancel}
              onSave={save}
              isSaving={isLoading}
              saveActionName={
                idCurrent
                  ? "Guardar evaluaciones de extintores"
                  : "Guardar inspección de extintores"
              }
              saveLabel={idCurrent ? "Guardar evaluaciones" : "Guardar inspección"}
              inline
            />
          </Paper>
        </Box>

        <Dialog open={isScannerOpen} onClose={closeScanner} fullWidth maxWidth="sm">
          <DialogTitle>Escanear QR de Equipo de Emergencia</DialogTitle>
          <DialogContent>
            {scannerError ? (
              <Alert severity="warning">{scannerError}</Alert>
            ) : (
              <Box sx={{ width: "100%", mt: 1 }}>
                {/* El aviso va sobre el visor negro: aparecer y quitarse no mueve
                    el diálogo. */}
                <Box sx={{ position: "relative" }}>
                  <video
                    ref={setVideoRef}
                    autoPlay
                    muted
                    playsInline
                    // Visor de tamaño fijo (cuadrado, como el QR): antes tomaba
                    // el tamaño del stream y el diálogo brincaba al llegar la
                    // imagen o al girar la cámara (RUM: CLS 0.37 en tablets).
                    // La lectura usa el cuadro completo de la cámara, no éste.
                    style={{
                      display: "block",
                      width: "100%",
                      aspectRatio: "1 / 1",
                      maxHeight: "60vh",
                      objectFit: "cover",
                      borderRadius: 8,
                      background: "#000",
                    }}
                  />
                  {cameraPrompt && (
                    <Alert
                      severity="info"
                      sx={{ position: "absolute", left: 12, right: 12, bottom: 12 }}
                    >
                      {CAMERA_PROMPT_HINT}
                    </Alert>
                  )}
                </Box>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Apunte la cámara al QR impreso del equipo de emergencia.
                </Typography>
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={closeScanner} startIcon={<CloseIcon />}>
              Cerrar
            </Button>
          </DialogActions>
        </Dialog>
        {confirmDialog}
      </Box>
    </LocalizationProvider>
  );
};

export default ExtinguisherInspectionFormPage;

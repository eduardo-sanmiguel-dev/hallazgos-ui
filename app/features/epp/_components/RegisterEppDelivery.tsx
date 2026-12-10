import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { Button } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";

import DialogCreateEpp from "./DialogCreateEpp";
import { useIdempotencyKey } from "@hooks";
import { EppService } from "@services";
import { endings, showEnding } from "@shared/utils/endings";

interface Props {
  /** Recarga la lista tras registrar una entrega. */
  onCreated: () => unknown;
}

/**
 * Botón "Registrar entrega" con su diálogo. El estado de abierto vive aquí y
 * no en la página: antes, abrir el diálogo volvía a pintar la página entera
 * (filtros y tabla) en el mismo toque; en una tablet de planta el clic
 * tardaba hasta 0.7 s en responder (RUM: INP de /epp).
 */
export default function RegisterEppDelivery({ onCreated }: Props) {
  const [open, setOpen] = useState<boolean>(false);
  // Una clave por entrega: un reintento tras un corte no la duplica.
  const submission = useIdempotencyKey();

  const createMutation = useMutation({
    mutationFn: (form: Parameters<typeof EppService.create>[0]) =>
      EppService.create(form, { idempotencyKey: submission.key() }),
    onSuccess: (_, form) => {
      submission.settle();
      // Antes se cerraba sin avisar: no quedaba claro si se guardó.
      showEnding(
        endings.eppDelivered(
          form.equipments.length,
          form.equipments.reduce((total, { quantity }) => total + quantity, 0),
        ),
      );
      setOpen(false);
      return onCreated();
    },
    onError: (error) => submission.settle(error),
  });

  return (
    <>
      <DialogCreateEpp
        open={open}
        create={(form) => {
          const confirm = Object.keys(form).length > 0;
          if (!confirm) {
            // Se descartó lo capturado: la próxima entrega es otra.
            submission.settle();
            return setOpen(false);
          }
          // El diálogo muestra el error: se propaga.
          return createMutation.mutateAsync(form);
        }}
      />
      <Button
        data-dd-action-name="Registrar entrega de EPP"
        variant="contained"
        onClick={() => setOpen(true)}
        startIcon={<AddIcon />}
      >
        Registrar entrega
      </Button>
    </>
  );
}

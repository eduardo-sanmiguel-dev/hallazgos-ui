import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { Button } from "@mui/material";
import { Stack } from "@mui/material";
import { TextField } from "@mui/material";
import SendIcon from "@mui/icons-material/Send";

import type { EvidenceRowComment } from "@interfaces";
import { EvidencesService } from "@services";
import { useUserSessionStore } from "@store";
import { notify } from "@shared/utils";
import ListComments from "./ListComments";

interface Props {
  evidenceId: number;
  comments: EvidenceRowComment[];
  onCommentsChange: (comments: EvidenceRowComment[]) => void;
  /** Zona horaria de la planta del hallazgo. */
  timeZone?: string;
}

// Comentarios del hallazgo a la vista (antes, en una pestaña aparte) y el
// campo para agregar uno. Ctrl/Cmd + Enter también envía.
export default function EvidenceComments({
  evidenceId,
  comments,
  onCommentsChange,
  timeZone,
}: Props) {
  const [comment, setComment] = useState("");
  const userName = useUserSessionStore((state) => state.name);
  // Doherty: el comentario aparece al instante en la conversación ("Enviando…")
  // y el campo queda libre; antes no se veía nada hasta que respondía la API.
  // Si falla, el aviso lo muestra el interceptor y el texto vuelve al campo
  // para reintentar.
  const commentMutation = useMutation({
    mutationFn: (text: string) => EvidencesService.addComment(evidenceId, text),
    onSuccess: (data) => {
      notify("Comentario agregado correctamente", true);
      onCommentsChange(data.comments);
    },
    onError: (_error, text) => setComment((current) => current || text),
  });
  const isSending = commentMutation.isPending;
  const canSend = !!comment.trim() && !isSending;

  const send = () => {
    if (!canSend) return;
    commentMutation.mutate(comment);
    setComment("");
  };

  return (
    <Stack spacing={2}>
      <ListComments
        comments={comments}
        timeZone={timeZone}
        pending={isSending ? { comment: commentMutation.variables ?? "", userName } : undefined}
      />
      <Stack spacing={1}>
        <TextField
          fullWidth
          multiline
          minRows={2}
          label="Agregar comentario"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              send();
            }
          }}
          helperText="Ctrl + Enter para enviar"
        />
        <Button
          variant="contained"
          onClick={send}
          disabled={!canSend}
          loading={isSending}
          loadingPosition="start"
          startIcon={<SendIcon />}
          sx={{ alignSelf: { xs: "stretch", sm: "flex-end" } }}
        >
          Comentar
        </Button>
      </Stack>
    </Stack>
  );
}

import { useInitialFocus } from "@hooks/useInitialFocus";
import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { TextField } from "@mui/material";
import { Button } from "@mui/material";
import { Box } from "@mui/material";

import { AuthService } from "@services/auth.service";
import { notify, isValidEmail } from "@shared/utils";

interface Props {
  setForgotPassword: (value: boolean) => void;
}

const FormForgotPassword = ({ setForgotPassword }: Props) => {
  const forgotMutation = useMutation({
    mutationFn: AuthService.forgotPassword,
    onSuccess: ({ message }) => {
      notify(message, true);
      setForgotPassword(false);
    },
  });
  const isLoading = forgotMutation.isPending;
  const initialFocus = useInitialFocus<HTMLInputElement>();
  const [email, setEmail] = useState(import.meta.env.VITE_DEV_LOGIN_EMAIL);

  const login = async () => {
    const emailClear = email.trim();

    if (!emailClear) {
      notify("El correo electrónico es requerido");
      return;
    }

    if (!isValidEmail(emailClear)) {
      notify("El correo electrónico no es válido");
      return;
    }

    // Sin espacios: el API valida que sea un correo (400 si sobran).
    forgotMutation.mutate(emailClear);
  };

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void login();
      }}
      sx={{ mt: 1 }}
    >
      <TextField
        margin="normal"
        fullWidth
        label="Correo Electrónico"
        autoComplete="email"
        inputRef={initialFocus}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Button
        type="submit"
        fullWidth
        variant="contained"
        sx={{ mt: 3, mb: 2 }}
        loading={isLoading}
        loadingPosition="start"
        disabled={isLoading}
      >
        Enviar correo de recuperación
      </Button>
    </Box>
  );
};

export default FormForgotPassword;

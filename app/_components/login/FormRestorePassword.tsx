import { useInitialFocus } from "@hooks/useInitialFocus";
import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useRouter, useSearchParams } from "@shared/navigation";

import { Button } from "@mui/material";
import { TextField } from "@mui/material";
import { Box } from "@mui/material";

import { notify, isValidEmail } from "@shared/utils";
import { AuthService } from "@services/auth.service";

const FormRestorePassword = () => {
  const initialFocus = useInitialFocus<HTMLInputElement>();
  const [email, setEmail] = useState(import.meta.env.VITE_DEV_LOGIN_EMAIL);
  const [password, setPassword] = useState(import.meta.env.VITE_DEV_LOGIN_PASSWORD);
  const [passwordConfirm, setPasswordConfirm] = useState(import.meta.env.VITE_DEV_LOGIN_PASSWORD);

  const router = useRouter();
  // Token del enlace del correo (?token=...): el API lo exige.
  const token = useSearchParams().get("token") || "";

  const restoreMutation = useMutation({
    mutationFn: AuthService.loginRestorePassword,
    onSuccess: ({ message }) => {
      notify(message, true);
      // replace: "Atrás" no vuelve al enlace con el token (ya no sirve).
      router.replace("/dashboard");
    },
  });
  // El spinner sigue mientras navega al dashboard.
  const isLoading = restoreMutation.isPending || restoreMutation.isSuccess;

  const login = async () => {
    const emailClear = email.trim();
    const passwordClear = password.trim();
    const passwordConfirmClear = passwordConfirm.trim();

    if (!emailClear) {
      notify("El correo electrónico es requerido");
      return;
    }

    if (!passwordClear) {
      notify("La contraseña es requerida");
      return;
    }

    if (passwordClear !== passwordConfirmClear) {
      notify("Las contraseñas no coinciden");
      return;
    }

    if (!isValidEmail(emailClear)) {
      notify("El correo electrónico no es válido");
      return;
    }

    restoreMutation.mutate({ email: emailClear, password: passwordClear, token });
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
      <TextField
        margin="normal"
        fullWidth
        label="Nueva contraseña"
        autoComplete="off"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <TextField
        margin="normal"
        fullWidth
        label="Repetir contraseña"
        autoComplete="off"
        type="password"
        value={passwordConfirm}
        onChange={(e) => setPasswordConfirm(e.target.value)}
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
        Restablecer contraseña y entrar
      </Button>
    </Box>
  );
};

export default FormRestorePassword;

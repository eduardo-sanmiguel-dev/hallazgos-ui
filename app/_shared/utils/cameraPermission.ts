// Anticipation: el navegador pedía la cámara sin contexto y, si alguien
// elegía "Bloquear" por sorpresa, recuperarlo en el celular es complicado.
// Si todavía no se ha dado permiso, mientras el navegador lo pide se avisa
// para qué es. Si ya se dio (o no se puede saber), no se dice nada.

export const CAMERA_PROMPT_HINT =
  "El navegador te pedirá permiso para usar la cámara: elige «Permitir» para leer el QR.";

type PermissionsLike = Pick<Permissions, "query"> | undefined;

/** Estado del permiso de cámara; `unknown` si el navegador no lo informa. */
export const cameraPermissionState = async (
  permissions: PermissionsLike = typeof navigator === "undefined"
    ? undefined
    : navigator.permissions,
): Promise<PermissionState | "unknown"> => {
  if (!permissions?.query) return "unknown";
  try {
    return (await permissions.query({ name: "camera" as PermissionName })).state;
  } catch {
    // Firefox anterior no conoce "camera".
    return "unknown";
  }
};

// Sesión compartida entre pestañas: la cookie es una sola, pero cada pestaña
// guarda quién es el usuario. Si en otra pestaña se inicia o cierra sesión
// (p. ej. otra persona en una computadora de planta), esta seguía mostrando
// al usuario anterior mientras la API ya guardaba con la cookie nueva. Al
// recibir el aviso, la pestaña se recarga y vuelve a consultar la sesión.

export const SESSION_CHANNEL = "hallazgos-session";
const SESSION_CHANGED = "session-changed";

// BroadcastChannel también entrega a los demás canales de la misma pestaña:
// sin este id, la pestaña que inicia o cierra sesión se recargaba a sí misma.
const TAB_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

type ChannelFactory = (name: string) => BroadcastChannel;
interface SessionMessage {
  type?: string;
  from?: string;
}

const defaultChannel: ChannelFactory = (name) => new BroadcastChannel(name);
const supported = () => typeof BroadcastChannel !== "undefined";

/** Avisa a las demás pestañas que cambió la sesión. */
export const announceSessionChange = (
  createChannel: ChannelFactory = defaultChannel,
  from = TAB_ID,
) => {
  if (!supported()) return;
  try {
    const channel = createChannel(SESSION_CHANNEL);
    channel.postMessage({ type: SESSION_CHANGED, from } satisfies SessionMessage);
    channel.close();
  } catch {
    // Sin el aviso, las demás pestañas se actualizan en su siguiente consulta.
  }
};

/** Escucha los cambios de sesión de otras pestañas; devuelve cómo dejar de escuchar. */
export const listenSessionChanges = (
  onChange: () => void,
  createChannel: ChannelFactory = defaultChannel,
  self = TAB_ID,
) => {
  if (!supported()) return () => undefined;
  const channel = createChannel(SESSION_CHANNEL);
  channel.onmessage = (event: MessageEvent<SessionMessage | null>) => {
    if (event.data?.type === SESSION_CHANGED && event.data.from !== self) onChange();
  };
  return () => channel.close();
};

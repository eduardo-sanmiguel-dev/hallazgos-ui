import type { Key } from "react";

// Registros recién guardados: el formulario (o la acción) los anota y la
// lista los enfatiza al mostrarlos, una sola vez. Change blindness: sin esto,
// al volver a la lista nada decía cuál registro cambió. Caduca para no
// enfatizarlos si se vuelve a la lista mucho después.

export type SavedKind = "created" | "updated";

export interface JustSaved {
  ids: string[];
  kind: SavedKind;
}

const TTL_MS = 30_000;

let pending: { list: string; ids: string[]; kind: SavedKind; at: number } | null = null;

/** Anota lo guardado para la lista `list` (su ruta, p. ej. "/zones"). */
export function markJustSaved(
  list: string,
  ids: Key | readonly Key[],
  kind: SavedKind,
  now = Date.now(),
) {
  const all = (Array.isArray(ids) ? ids : [ids]).map(String);
  pending = all.length ? { list, ids: all, kind, at: now } : null;
}

/** Lo anotado para `list` (vigente), sin consumirlo. */
export function pendingJustSaved(list: string, now = Date.now()): JustSaved | null {
  if (!pending || pending.list !== list) return null;
  if (now - pending.at > TTL_MS) {
    pending = null;
    return null;
  }
  return { ids: pending.ids, kind: pending.kind };
}

/** Lo anotado para `list` que está entre `present`; no lo consume. */
export function peekJustSaved(
  list: string,
  present: readonly Key[],
  now = Date.now(),
): JustSaved | null {
  const saved = pendingJustSaved(list, now);
  if (!saved) return null;
  const shown = new Set(present.map(String));
  const ids = saved.ids.filter((id) => shown.has(id));
  return ids.length ? { ids, kind: saved.kind } : null;
}

/** Ya se enfatizó (o ya no aplica): no se repite. */
export function clearJustSaved() {
  pending = null;
}

/**
 * Ids de lo guardado: el que se editaba o, en un alta, los que devolvió el
 * API (un registro o varios, en altas en lote).
 */
export function savedRecordIds(data: unknown, editingId?: Key | null): Key[] {
  if (editingId != null && editingId !== "" && editingId !== 0) return [editingId];
  const idOf = (item: unknown) =>
    item && typeof item === "object" && "id" in item ? (item.id as Key) : null;
  return (Array.isArray(data) ? data : [data]).map(idOf).filter((id) => id != null);
}

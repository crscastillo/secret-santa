// Thin client for the Supabase RPC functions (see supabase/secret_santa.sql).
// The publishable (anon) key is designed to be public; access is limited by the SQL functions.
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

export const cloudEnabled = Boolean(URL_ && KEY);

export class CloudError extends Error {}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new CloudError(body?.message ?? "error");
  return body as T;
}

export interface EventInfo {
  name: string;
  budget: string;
  drawn: boolean;
  participants: string[];
}
export interface Mine {
  event: string;
  budget: string;
  giver: string;
  drawn: boolean;
  receiver: string | null;
}

export const createEvent = (name: string, budget: string) =>
  rpc<{ id: string; admin_token: string }>("ss_create_event", { p_name: name, p_budget: budget });
export const getEvent = (id: string) => rpc<EventInfo | null>("ss_get_event", { p_id: id });
export const joinEvent = (id: string, name: string) =>
  rpc<{ token: string }>("ss_join_event", { p_id: id, p_name: name });
export const removePerson = (id: string, admin: string, name: string) =>
  rpc<null>("ss_remove_participant", { p_id: id, p_admin: admin, p_name: name });
export const drawEvent = (id: string, admin: string) => rpc<null>("ss_draw", { p_id: id, p_admin: admin });
export const reveal = (token: string) => rpc<Mine | null>("ss_reveal", { p_token: token });

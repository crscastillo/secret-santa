// Remembers the parties this browser has created, so the organizer doesn't
// need to keep the admin link around manually.
const KEY = "ss-my-events";

export interface MyEvent {
  id: string;
  admin: string;
  name: string;
  createdAt: number;
}

export function listMyEvents(): MyEvent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function rememberEvent(id: string, admin: string, name: string) {
  try {
    const cur = listMyEvents().filter((e) => e.id !== id);
    cur.unshift({ id, admin, name, createdAt: Date.now() });
    localStorage.setItem(KEY, JSON.stringify(cur.slice(0, 50)));
  } catch {}
}

export function forgetEvent(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(listMyEvents().filter((e) => e.id !== id)));
  } catch {}
}

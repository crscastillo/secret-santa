// Remembers the parties this browser has a stake in — created (admin) or
// joined (guest) — so links aren't lost if the tab closes.
const ADMIN_KEY = "ss-my-events";
const GUEST_KEY = "ss-my-joined";

export interface AdminEvent {
  id: string;
  admin: string;
  name: string;
  createdAt: number;
}
export interface GuestEvent {
  id: string;
  token: string;
  name: string;
  joinedAt: number;
}
export interface PartyEntry {
  id: string;
  name: string;
  role: "admin" | "guest";
  href: string;
  at: number;
}

function readList<T>(key: string): T[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function rememberEvent(id: string, admin: string, name: string) {
  try {
    const cur = readList<AdminEvent>(ADMIN_KEY).filter((e) => e.id !== id);
    cur.unshift({ id, admin, name, createdAt: Date.now() });
    localStorage.setItem(ADMIN_KEY, JSON.stringify(cur.slice(0, 50)));
  } catch {}
}

export function forgetEvent(id: string) {
  try {
    localStorage.setItem(ADMIN_KEY, JSON.stringify(readList<AdminEvent>(ADMIN_KEY).filter((e) => e.id !== id)));
  } catch {}
}

export function rememberJoin(id: string, token: string, name: string) {
  try {
    const cur = readList<GuestEvent>(GUEST_KEY).filter((e) => e.id !== id);
    cur.unshift({ id, token, name, joinedAt: Date.now() });
    localStorage.setItem(GUEST_KEY, JSON.stringify(cur.slice(0, 50)));
  } catch {}
}

export function forgetGuest(id: string) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(readList<GuestEvent>(GUEST_KEY).filter((e) => e.id !== id)));
  } catch {}
}

/** Both roles combined, newest first, for the home-screen dashboard. */
export function listMyParties(): PartyEntry[] {
  const admin = readList<AdminEvent>(ADMIN_KEY).map((e) => ({
    id: e.id,
    name: e.name,
    role: "admin" as const,
    href: `#/a/${e.id}.${e.admin}`,
    at: e.createdAt,
  }));
  const guest = readList<GuestEvent>(GUEST_KEY).map((e) => ({
    id: e.id,
    name: e.name,
    role: "guest" as const,
    href: `#/e/${e.id}`,
    at: e.joinedAt,
  }));
  return [...admin, ...guest].sort((a, b) => b.at - a.at);
}

export function forgetParty(entry: PartyEntry) {
  if (entry.role === "admin") forgetEvent(entry.id);
  else forgetGuest(entry.id);
}

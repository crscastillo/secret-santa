// Thin client for Supabase Storage: each party is one JSON file in the
// "secret-santa" bucket (see supabase/secret_santa_bucket.sql). No security —
// anyone with the project's URL/key can read or write any party file.
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
const BUCKET = "secret-santa";

export const cloudEnabled = Boolean(URL_ && KEY);

export class CloudError extends Error {}

function uid(): string {
  return crypto.randomUUID();
}

interface Participant {
  id: string;
  name: string;
  token: string;
  receiverId: string | null;
  revealed: boolean;
}
interface Party {
  id: string;
  adminToken: string;
  name: string;
  budget: string;
  activatedAt: string | null;
  drawnAt: string | null;
  participants: Participant[];
}

const objectUrl = (id: string) => `${URL_}/storage/v1/object/${BUCKET}/${id}.json`;

async function getParty(id: string): Promise<Party | null> {
  const res = await fetch(objectUrl(id), { headers: { apikey: KEY! } });
  if (!res.ok) {
    // Storage returns HTTP 400 with {"statusCode":"404", error:"not_found"} for a
    // missing object, not an HTTP 404 — check the body, not just the status line.
    const body = await res.json().catch(() => null);
    if (res.status === 404 || body?.statusCode === "404" || body?.error === "not_found") return null;
    throw new CloudError("error");
  }
  return (await res.json()) as Party;
}

async function putParty(party: Party): Promise<void> {
  const res = await fetch(objectUrl(party.id), {
    method: "POST",
    headers: {
      apikey: KEY!,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      "x-upsert": "true",
    },
    body: JSON.stringify(party),
  });
  if (!res.ok) throw new CloudError("error");
}

export interface EventInfo {
  name: string;
  budget: string;
  active: boolean;
  drawn: boolean;
  participants: string[];
  pickedCount: number;
}
export interface Mine {
  event: string;
  budget: string;
  giver: string;
  active: boolean;
  picked: boolean;
  receiver: string | null;
}

export async function createEvent(name: string, budget: string): Promise<{ id: string; admin_token: string }> {
  const party: Party = {
    id: uid(),
    adminToken: uid(),
    name: (name ?? "").trim().slice(0, 50),
    budget: (budget ?? "").trim().slice(0, 20),
    activatedAt: null,
    drawnAt: null,
    participants: [],
  };
  await putParty(party);
  return { id: party.id, admin_token: party.adminToken };
}

export async function getEvent(id: string): Promise<EventInfo | null> {
  const party = await getParty(id);
  if (!party) return null;
  return {
    name: party.name,
    budget: party.budget,
    active: party.activatedAt !== null,
    drawn: party.drawnAt !== null,
    participants: party.participants.map((p) => p.name),
    pickedCount: party.participants.filter((p) => p.revealed).length,
  };
}

function addToParty(party: Party, name: string): string {
  if (party.activatedAt !== null) throw new CloudError("already_started");
  if (party.participants.length >= 100) throw new CloudError("full");
  const n = (name ?? "").trim().slice(0, 40);
  if (!n) throw new CloudError("bad_name");
  if (party.participants.some((p) => p.name.toLowerCase() === n.toLowerCase())) {
    throw new CloudError("name_taken");
  }
  const token = uid();
  party.participants.push({ id: uid(), name: n, token, receiverId: null, revealed: false });
  return token;
}

export async function joinEvent(id: string, name: string): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party) throw new CloudError("not_found");
  const token = addToParty(party, name);
  await putParty(party);
  return { token };
}

/** Organizer adds someone who can't join themselves. Returns their personal token to share. */
export async function addParticipant(id: string, admin: string, name: string): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  const token = addToParty(party, name);
  await putParty(party);
  return { token };
}

export async function removePerson(id: string, admin: string, name: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin || party.activatedAt !== null) throw new CloudError("forbidden");
  party.participants = party.participants.filter((p) => p.name !== name);
  await putParty(party);
  return null;
}

/**
 * Organizer opens the picking phase. The full match-up is drawn right now (a random
 * cyclic shuffle — nobody gets themselves) but kept hidden per person until they pick
 * their own paper; "picking" only reveals an already-fixed match, so no one's result
 * can change after they've seen it.
 */
export async function activateEvent(id: string, admin: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  if (party.activatedAt !== null) throw new CloudError("already_started");
  if (party.participants.length < 3) throw new CloudError("too_few");
  const shuffled = [...party.participants].sort(() => Math.random() - 0.5);
  shuffled.forEach((p, i) => {
    p.receiverId = shuffled[(i + 1) % shuffled.length].id;
    p.revealed = false;
  });
  party.activatedAt = new Date().toISOString();
  await putParty(party);
  return null;
}

async function listPartyIds(): Promise<string[]> {
  const res = await fetch(`${URL_}/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: "", limit: 1000 }),
  });
  if (!res.ok) throw new CloudError("error");
  const files = (await res.json()) as { name: string }[];
  return files.filter((f) => f.name.endsWith(".json")).map((f) => f.name.replace(/\.json$/, ""));
}

export async function reveal(token: string): Promise<Mine | null> {
  // No index from token -> party, so every party file is listed and searched
  // for the matching token. Fine at this app's scale.
  const ids = await listPartyIds();
  for (const id of ids) {
    const party = await getParty(id);
    const me = party?.participants.find((p) => p.token === token);
    if (!party || !me) continue;
    const receiver = me.revealed && me.receiverId ? party.participants.find((p) => p.id === me.receiverId) : undefined;
    return {
      event: party.name,
      budget: party.budget,
      giver: me.name,
      active: party.activatedAt !== null,
      picked: me.revealed,
      receiver: receiver ? receiver.name : null,
    };
  }
  return null;
}

/** Reveal my already-drawn match. Idempotent — picking again just re-shows the same result. */
export async function pickPaper(token: string): Promise<{ receiver: string }> {
  const ids = await listPartyIds();
  for (const id of ids) {
    const party = await getParty(id);
    const me = party?.participants.find((p) => p.token === token);
    if (!party || !me) continue;
    if (party.activatedAt === null) throw new CloudError("not_active");
    if (!me.revealed) {
      me.revealed = true;
      if (party.participants.every((p) => p.revealed)) party.drawnAt = new Date().toISOString();
      await putParty(party);
    }
    const target = party.participants.find((p) => p.id === me.receiverId)!;
    return { receiver: target.name };
  }
  throw new CloudError("not_found");
}

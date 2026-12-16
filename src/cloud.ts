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
}
interface Party {
  id: string;
  adminToken: string;
  name: string;
  budget: string;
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

export async function createEvent(name: string, budget: string): Promise<{ id: string; admin_token: string }> {
  const party: Party = {
    id: uid(),
    adminToken: uid(),
    name: (name ?? "").trim().slice(0, 50),
    budget: (budget ?? "").trim().slice(0, 20),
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
    drawn: party.drawnAt !== null,
    participants: party.participants.map((p) => p.name),
  };
}

export async function joinEvent(id: string, name: string): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party) throw new CloudError("not_found");
  if (party.drawnAt !== null) throw new CloudError("already_drawn");
  if (party.participants.length >= 100) throw new CloudError("full");
  const n = (name ?? "").trim().slice(0, 40);
  if (!n) throw new CloudError("bad_name");
  if (party.participants.some((p) => p.name.toLowerCase() === n.toLowerCase())) {
    throw new CloudError("name_taken");
  }
  const token = uid();
  party.participants.push({ id: uid(), name: n, token, receiverId: null });
  await putParty(party);
  return { token };
}

export async function removePerson(id: string, admin: string, name: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin || party.drawnAt !== null) throw new CloudError("forbidden");
  party.participants = party.participants.filter((p) => p.name !== name);
  await putParty(party);
  return null;
}

export async function drawEvent(id: string, admin: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  if (party.drawnAt !== null) throw new CloudError("already_drawn");
  const ps = party.participants;
  if (ps.length < 3) throw new CloudError("too_few");

  // Shuffle, then each person gives to the next in the cycle (nobody gets themself).
  const order = [...ps];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < order.length; i++) {
    order[i].receiverId = order[(i + 1) % order.length].id;
  }
  party.drawnAt = new Date().toISOString();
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
    const receiver = me.receiverId ? party.participants.find((p) => p.id === me.receiverId) : undefined;
    return {
      event: party.name,
      budget: party.budget,
      giver: me.name,
      drawn: party.drawnAt !== null,
      receiver: receiver ? receiver.name : null,
    };
  }
  return null;
}

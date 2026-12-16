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

/** Shared by everyone the organizer types into the admin page (as opposed to self-joining). */
export const ADMIN_GROUP = "admin";

interface Participant {
  id: string;
  name: string;
  token: string;
  receiverId: string | null;
  revealed: boolean;
  /**
   * Everyone added together in one sitting — the organizer's admin-page batch, or one
   * invitee's own "add someone without a phone" batch — shares a groupId. A solo
   * self-joiner gets a group of her own.
   */
  groupId: string;
  /** The one person in the group who actually plays — her own draw tries to avoid her groupmates. */
  isSelf: boolean;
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

export interface ParticipantInfo {
  name: string;
  groupId: string;
  isSelf: boolean;
}
export interface EventInfo {
  name: string;
  budget: string;
  active: boolean;
  drawn: boolean;
  participants: ParticipantInfo[];
  pickedCount: number;
  hasOrganizer: boolean;
}
export interface Mine {
  eventId: string;
  event: string;
  budget: string;
  giver: string;
  active: boolean;
  picked: boolean;
  receiver: string | null;
  /** How many papers to show on the picking screen: the real candidates I could have gotten. */
  papers: number;
}
export interface GroupMate {
  name: string;
  token: string;
  picked: boolean;
}
export interface Allocation {
  name: string;
  groupId: string;
  isSelf: boolean;
  receiver: string;
  picked: boolean;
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
    participants: party.participants.map((p) => ({ name: p.name, groupId: p.groupId, isSelf: p.isSelf })),
    pickedCount: party.participants.filter((p) => p.revealed).length,
    hasOrganizer: party.participants.some((p) => p.isSelf && p.groupId === ADMIN_GROUP),
  };
}

function addToParty(party: Party, name: string, groupId: string, isSelf: boolean): string {
  if (party.activatedAt !== null) throw new CloudError("already_started");
  if (party.participants.length >= 100) throw new CloudError("full");
  const n = (name ?? "").trim().slice(0, 40);
  if (!n) throw new CloudError("bad_name");
  if (party.participants.some((p) => p.name.toLowerCase() === n.toLowerCase())) {
    throw new CloudError("name_taken");
  }
  const token = uid();
  party.participants.push({ id: uid(), name: n, token, receiverId: null, revealed: false, groupId, isSelf });
  return token;
}

export async function joinEvent(id: string, name: string): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party) throw new CloudError("not_found");
  const token = addToParty(party, name, uid(), true);
  await putParty(party);
  return { token };
}

/**
 * Invitee adds someone who can't join themselves (a partner, a kid without a phone) to
 * her own group, using her own personal token. Returns their personal link token.
 */
export async function addToGroup(id: string, myToken: string, name: string): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party) throw new CloudError("not_found");
  const me = party.participants.find((p) => p.token === myToken);
  if (!me) throw new CloudError("forbidden");
  const token = addToParty(party, name, me.groupId, false);
  await putParty(party);
  return { token };
}

/**
 * Organizer adds someone who can't join themselves. Returns their personal token to share.
 * Pass asOrganizer when the organizer is adding her own name, so her own draw can try to
 * exclude the other names she typed in herself (see activateEvent).
 */
export async function addParticipant(
  id: string,
  admin: string,
  name: string,
  asOrganizer = false,
): Promise<{ token: string }> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  const token = addToParty(party, name, ADMIN_GROUP, asOrganizer);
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
 * Everyone the organizer typed into the admin form shares the single ADMIN_GROUP bucket,
 * whoever actually added them — it's bookkeeping, not a real household, so excluding it
 * wholesale would mean nobody in an all-admin-added party could ever match anybody (the
 * usual case, since there'd be no one left outside the bucket). Only the organizer's own
 * entry (if she plays) has a personal reason to dodge it. Every other group — a self-joiner
 * and whoever she added without a phone — is a real household, so everyone in it, not just
 * whoever happened to type the names in, gets to dodge their own groupmates.
 */
function protectedFromOwnGroup(p: Participant): boolean {
  return p.isSelf || p.groupId !== ADMIN_GROUP;
}

/**
 * Organizer opens the picking phase. The full match-up is drawn right now (a random
 * cyclic shuffle — nobody gets themselves) but kept hidden per person until they pick
 * their own paper; "picking" only reveals an already-fixed match, so no one's result
 * can change after they've seen it.
 *
 * Everyone in a real group (see protectedFromOwnGroup) gets, via rejection sampling over
 * a few hundred reshuffles, a best-effort guarantee that her own match isn't one of her
 * own groupmates — picking a name you already know isn't much of a surprise. When that
 * can't be satisfied (e.g. every player was added by the same person), we fall back to a
 * plain derangement.
 */
export async function activateEvent(id: string, admin: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  if (party.activatedAt !== null) throw new CloudError("already_started");
  if (party.participants.length < 3) throw new CloudError("too_few");

  const ps = party.participants;
  const protectedIds = ps.filter(protectedFromOwnGroup).map((p) => p.id);
  let order = ps;
  let receivers: Participant[] = [];
  const maxAttempts = protectedIds.length > 0 ? 300 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    order = [...ps].sort(() => Math.random() - 0.5);
    receivers = order.map((_, i) => order[(i + 1) % order.length]);
    const ok = protectedIds.every((pid) => {
      const idx = order.findIndex((p) => p.id === pid);
      return receivers[idx].groupId !== order[idx].groupId;
    });
    if (ok) break;
  }
  order.forEach((p, i) => {
    p.receiverId = receivers[i].id;
    p.revealed = false;
  });
  party.activatedAt = new Date().toISOString();
  await putParty(party);
  return null;
}

/** Organizer-only: every match, so she has a backup if someone loses their link or never opens it. */
export async function getAllocations(id: string, admin: string): Promise<Allocation[]> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  if (party.activatedAt === null) throw new CloudError("not_active");
  return party.participants.map((p) => ({
    name: p.name,
    groupId: p.groupId,
    isSelf: p.isSelf,
    receiver: party.participants.find((r) => r.id === p.receiverId)?.name ?? "",
    picked: p.revealed,
  }));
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
    // Only show a group-shrunk count for someone who actually gets that protection (see
    // protectedFromOwnGroup) — otherwise every candidate but herself is genuinely in play.
    const outsideGroup = party.participants.filter((p) => p.groupId !== me.groupId).length;
    const papers = protectedFromOwnGroup(me) && outsideGroup > 0
      ? outsideGroup
      : Math.max(party.participants.length - 1, 1);
    return {
      eventId: id,
      event: party.name,
      budget: party.budget,
      giver: me.name,
      active: party.activatedAt !== null,
      picked: me.revealed,
      receiver: receiver ? receiver.name : null,
      papers,
    };
  }
  return null;
}

/**
 * Everyone else sharing my group (people I — or whoever added me — typed in together),
 * so one phone can be passed around them in turn instead of needing separate links.
 */
export async function myGroup(token: string): Promise<GroupMate[]> {
  const ids = await listPartyIds();
  for (const id of ids) {
    const party = await getParty(id);
    const me = party?.participants.find((p) => p.token === token);
    if (!party || !me) continue;
    return party.participants
      .filter((p) => p.groupId === me.groupId && p.id !== me.id)
      .map((p) => ({ name: p.name, token: p.token, picked: p.revealed }));
  }
  return [];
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

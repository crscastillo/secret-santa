// Thin client for Supabase: each party is one row's jsonb "data" column in the
// "secret_santa_parties" table (see supabase/secret_santa_table.sql), read and
// written directly by the browser through PostgREST. No security — anyone with
// the project's URL/key can read or write any party row.
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
const TABLE = "secret_santa_parties";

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
  /** When the party happens, as an ISO instant. Missing on parties made before dates existed. */
  date?: string | null;
  /** Try to keep each group from giving to its own members. Missing (older parties) = on. */
  separateGroups?: boolean;
  /** Set by the super page: hides the party from every link until unarchived. */
  archivedAt?: string | null;
  activatedAt: string | null;
  drawnAt: string | null;
  participants: Participant[];
}

const tableUrl = (query?: string) => `${URL_}/rest/v1/${TABLE}${query ? `?${query}` : ""}`;

/** The party row as stored, archived or not. Only the super page's archive toggle uses this. */
async function fetchParty(id: string): Promise<Party | null> {
  const res = await fetch(tableUrl(`id=eq.${id}&select=data`), {
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}` },
  });
  if (!res.ok) throw new CloudError("error");
  const rows = (await res.json()) as { data: Party }[];
  return rows.length > 0 ? rows[0].data : null;
}

/**
 * The party for every regular page (organizer, join, pick, matches). An archived party
 * reads as missing here, so none of its links work until the super page unarchives it.
 */
async function getParty(id: string): Promise<Party | null> {
  const party = await fetchParty(id);
  return party && !party.archivedAt ? party : null;
}

async function putParty(party: Party): Promise<void> {
  const res = await fetch(tableUrl(), {
    method: "POST",
    headers: {
      apikey: KEY!,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      // Upsert by the primary key (id) instead of erroring on an existing row.
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({ id: party.id, data: party, updated_at: new Date().toISOString() }),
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
  date: string | null;
  separateGroups: boolean;
  active: boolean;
  drawn: boolean;
  participants: ParticipantInfo[];
  pickedCount: number;
  hasOrganizer: boolean;
}
export interface Mine {
  event: string;
  budget: string;
  date: string | null;
  separateGroups: boolean;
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

export async function createEvent(
  name: string,
  budget: string,
  date = "",
  separateGroups = true,
): Promise<{ id: string; admin_token: string }> {
  const party: Party = {
    id: uid(),
    adminToken: uid(),
    name: (name ?? "").trim().slice(0, 50),
    budget: (budget ?? "").trim().slice(0, 20),
    date: date && !isNaN(Date.parse(date)) ? date : null,
    separateGroups,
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
    date: party.date ?? null,
    separateGroups: party.separateGroups !== false,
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

/**
 * Organizer fixes someone's name in place. Unlike remove + re-add, the person keeps
 * her token, so the link she already has keeps working (and so do her groupmates').
 */
export async function renamePerson(id: string, admin: string, oldName: string, newName: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin || party.activatedAt !== null) throw new CloudError("forbidden");
  const me = party.participants.find((p) => p.name === oldName);
  if (!me) throw new CloudError("not_found");
  const n = (newName ?? "").trim().slice(0, 40);
  if (!n) throw new CloudError("bad_name");
  if (party.participants.some((p) => p !== me && p.name.toLowerCase() === n.toLowerCase())) {
    throw new CloudError("name_taken");
  }
  me.name = n;
  await putParty(party);
  return null;
}

/**
 * Organizer-only: everyone's personal token, so she can resend a link to anyone who lost
 * theirs — before, during or after the picking — and open her own group's pick pages.
 * (She can already see every match, so this reveals nothing new to her.)
 */
export async function participantTokens(id: string, admin: string): Promise<Record<string, string>> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  return Object.fromEntries(party.participants.map((p) => [p.name, p.token]));
}

/** Organizer changes (or clears, with "") the party date — allowed at any stage. */
export async function setEventDate(id: string, admin: string, date: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin) throw new CloudError("forbidden");
  if (date && (isNaN(Date.parse(date)) || Date.parse(date) <= Date.now())) throw new CloudError("bad_date");
  party.date = date || null;
  await putParty(party);
  return null;
}

export async function removePerson(id: string, admin: string, name: string): Promise<null> {
  const party = await getParty(id);
  if (!party || party.adminToken !== admin || party.activatedAt !== null) throw new CloudError("forbidden");
  party.participants = party.participants.filter((p) => p.name !== name);
  await putParty(party);
  return null;
}

/**
 * With separateGroups on (the default), every group is a real household and tries to give
 * outside itself — including the organizer's own (everyone she typed in on the admin page).
 * When that's impossible (e.g. she typed in everybody), activateEvent falls back to a
 * plain draw. With it off, anyone can get anyone.
 */
function protectedFromOwnGroup(party: Party, _p: Participant): boolean {
  return party.separateGroups !== false;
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
  const protectedIds = ps.filter((p) => protectedFromOwnGroup(party, p)).map((p) => p.id);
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

/** Every personal link carries its own party id, so this reads that one file directly
 * instead of listing and scanning the whole bucket for a matching token. */
export async function reveal(id: string, token: string): Promise<Mine | null> {
  const party = await getParty(id);
  const me = party?.participants.find((p) => p.token === token);
  if (!party || !me) return null;
  const receiver = me.revealed && me.receiverId ? party.participants.find((p) => p.id === me.receiverId) : undefined;
  // Only show a group-shrunk count for someone who actually gets that protection (see
  // protectedFromOwnGroup) — otherwise every candidate but herself is genuinely in play.
  const outsideGroup = party.participants.filter((p) => p.groupId !== me.groupId).length;
  const papers = protectedFromOwnGroup(party, me) && outsideGroup > 0
    ? outsideGroup
    : Math.max(party.participants.length - 1, 1);
  return {
    event: party.name,
    budget: party.budget,
    date: party.date ?? null,
    separateGroups: party.separateGroups !== false,
    giver: me.name,
    active: party.activatedAt !== null,
    picked: me.revealed,
    receiver: receiver ? receiver.name : null,
    papers,
  };
}

/**
 * Everyone else sharing my group (people I — or whoever added me — typed in together),
 * so one phone can be passed around them in turn instead of needing separate links.
 */
export async function myGroup(id: string, token: string): Promise<GroupMate[]> {
  const party = await getParty(id);
  const me = party?.participants.find((p) => p.token === token);
  if (!party || !me) return [];
  return party.participants
    .filter((p) => p.groupId === me.groupId && p.id !== me.id)
    .map((p) => ({ name: p.name, token: p.token, picked: p.revealed }));
}

/** Reveal my already-drawn match. Idempotent — picking again just re-shows the same result. */
export async function pickPaper(id: string, token: string): Promise<{ receiver: string }> {
  const party = await getParty(id);
  const me = party?.participants.find((p) => p.token === token);
  if (!party || !me) throw new CloudError("not_found");
  if (party.activatedAt === null) throw new CloudError("not_active");
  if (!me.revealed) {
    me.revealed = true;
    if (party.participants.every((p) => p.revealed)) party.drawnAt = new Date().toISOString();
    await putParty(party);
  }
  const target = party.participants.find((p) => p.id === me.receiverId)!;
  return { receiver: target.name };
}

export interface SuperParty {
  id: string;
  adminToken: string;
  name: string;
  budget: string;
  date: string | null;
  updatedAt: string;
  archivedAt: string | null;
  activated: boolean;
  allPicked: boolean;
  people: { name: string; token: string; group: string; isSelf: boolean; receiver: string | null; picked: boolean }[];
}

/** Super-user view (#/super): every party in the table with its full match-up. */
export async function listAllParties(): Promise<SuperParty[]> {
  const res = await fetch(tableUrl("select=id,data,updated_at&order=updated_at.desc"), {
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}` },
    cache: "no-store",
  });
  if (!res.ok) throw new CloudError("error");
  const rows = (await res.json()) as { id: string; data: Party; updated_at: string }[];
  return rows.map(({ id, data: p, updated_at }) => {
    const ps = p.participants ?? [];
    return {
      id,
      adminToken: p.adminToken,
      name: p.name,
      budget: p.budget,
      date: p.date ?? null,
      updatedAt: updated_at,
      archivedAt: p.archivedAt ?? null,
      activated: p.activatedAt !== null,
      allPicked: p.drawnAt !== null,
      people: ps.map((x) => ({
        name: x.name,
        token: x.token,
        group: x.groupId === ADMIN_GROUP ? "organizer" : x.groupId,
        isSelf: x.isSelf,
        receiver: ps.find((r) => r.id === x.receiverId)?.name ?? null,
        picked: x.revealed,
      })),
    };
  });
}

/** Super page: archive (true) or bring back (false) a party. Nothing else about it changes. */
export async function setArchived(id: string, archived: boolean): Promise<void> {
  const party = await fetchParty(id);
  if (!party) throw new CloudError("not_found");
  party.archivedAt = archived ? new Date().toISOString() : null;
  await putParty(party);
}

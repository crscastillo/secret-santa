import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Link2, Pencil, Share2, Ticket, X } from "lucide-react";
import type { Dict } from "./i18n";
import { Reveal } from "./Reveal";
import {
  cloudEnabled, createEvent, getEvent, joinEvent, addToGroup, addParticipant, participantTokens, setEventDate, removePerson, renamePerson, activateEvent, reveal, pickPaper,
  myGroup, getAllocations, ADMIN_GROUP, type EventInfo, type Mine, type GroupMate, type ParticipantInfo, type Allocation,
} from "./cloud";
import { formatWhen, formatWhenShort, isoToLocal, isPast, toIso } from "./when";
import { DateField } from "./DateField";
import { enableNotify, notifyPermission, showNotification } from "./notify";
import { listMyParties, rememberEvent, rememberJoin, forgetParty, type PartyEntry } from "./myEvents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

function errText(t: Dict, e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  if (m === "name_taken") return t.errNameTaken;
  if (m === "already_started") return t.errStarted;
  if (m === "full") return t.errFull;
  if (m === "not_found") return t.errNotFound;
  if (m === "too_few") return t.errTooFew;
  return t.errGeneric;
}

const base = () => `${location.origin}${location.pathname}`;
const selfTokenKey = (id: string) => `ss-self-${id}`;
const selfNameKey = (id: string) => `ss-self-name-${id}`;

function Loading() {
  return (
    <Card>
      <CardContent className="items-center py-14">
        <div className="animate-bounce text-6xl">🎁</div>
      </CardContent>
    </Card>
  );
}

/** Small round action button used next to a person's name (copy link, remove, pick for them). */
function IconAction({
  onClick,
  label,
  variant = "ghost",
  children,
}: {
  onClick: () => void;
  label: string;
  variant?: "ghost" | "danger";
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-90",
        variant === "danger"
          ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          : "text-secondary hover:bg-secondary/10"
      )}
    >
      {children}
    </button>
  );
}

/** A single person row: avatar, name, optional tag, and a right-aligned action slot. */
function PersonRow({ name, tag, right }: { name: string; tag?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm shadow-black/[.02]">
      <Avatar name={name} className="h-9 w-9 text-sm" />
      <span className="flex-1 truncate font-semibold">{name}</span>
      {tag}
      {right && <div className="flex items-center gap-0.5">{right}</div>}
    </div>
  );
}

/** A numbered section of the organizer page: title, a one-line explanation, then its controls. */
function Step({ n, title, hint, children }: { n?: number; title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-start gap-3">
        {n !== undefined && (
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-extrabold text-primary">
            {n}
          </span>
        )}
        <div className="flex flex-col gap-0.5">
          <h2 className="font-extrabold leading-7">{title}</h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Clusters participants by who added them together, labeled by the group's own player (or the organizer). */
function groupParticipants<T extends ParticipantInfo>(t: Dict, participants: T[]) {
  const order: string[] = [];
  const byGroup = new Map<string, T[]>();
  for (const p of participants) {
    if (!byGroup.has(p.groupId)) {
      byGroup.set(p.groupId, []);
      order.push(p.groupId);
    }
    byGroup.get(p.groupId)!.push(p);
  }
  return order.map((groupId) => {
    const members = byGroup.get(groupId)!;
    const anchor = members.find((m) => m.isSelf);
    const label = groupId === ADMIN_GROUP ? t.groupOrganizer : anchor ? t.groupOf(anchor.name) : t.groupOrganizer;
    return { groupId, label, members };
  });
}

/** Renders a groupParticipants() result as labeled clusters (no label at all when there's only one group). */
function GroupedList<T extends ParticipantInfo>({
  t,
  groups,
  renderItem,
  keyFor,
}: {
  t: Dict;
  groups: ReturnType<typeof groupParticipants<T>>;
  renderItem: (p: T) => ReactNode;
  keyFor: (p: T) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <div key={g.groupId} className="flex flex-col gap-2">
          {groups.length > 1 && (
            <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{g.label}</div>
          )}
          <ul className="flex flex-col gap-2">
            {g.members.map((p) => (
              <li key={keyFor(p)}>{renderItem(p)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function NotFound({ t }: { t: Dict }) {
  return (
    <Card>
      <CardContent className="items-center py-10 text-center">
        <div className="text-6xl">🤔</div>
        <h1 className="text-2xl font-extrabold">{t.errNotFound}</h1>
        <Button asChild className="w-full">
          <a href="#/">{t.home}</a>
        </Button>
      </CardContent>
    </Card>
  );
}

/** Button on the home screen: creates a shared event and opens the organizer page. */
export function InviteButton({
  t, event, budget, date = "", separateGroups = true, disabled = false, primary,
}: {
  t: Dict;
  event: string;
  budget: string;
  date?: string;
  separateGroups?: boolean;
  disabled?: boolean;
  primary?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!cloudEnabled) return null;
  return (
    <div className="flex flex-col gap-2">
      <Button
        size="lg"
        variant={primary ? "default" : "outline"}
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await createEvent(event, budget, date, separateGroups);
            rememberEvent(r.id, r.admin_token, event.trim());
            location.hash = `#/a/${r.id}.${r.admin_token}`;
          } catch (e) {
            setErr(errText(t, e));
            setBusy(false);
          }
        }}
      >
        {primary ? "🎁" : "🔗"} {busy ? t.creating : primary ? t.createParty : t.invite}
      </Button>
      <p className="text-center text-sm text-muted-foreground">{t.inviteHint}</p>
      {err && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{err}</p>}
    </div>
  );
}

function useEvent(id: string, poll = false) {
  const [ev, setEv] = useState<EventInfo | null | undefined>(undefined);
  const load = useCallback(() => getEvent(id).then(setEv).catch(() => setEv((c) => (c === undefined ? null : c))), [id]);
  useEffect(() => {
    load();
    if (!poll) return;
    const i = setInterval(load, 5000);
    return () => clearInterval(i);
  }, [load, poll]);
  return { ev, load };
}

/** Organizer page: share invite link, watch people join, draw. */
export function Admin({ t, id, admin }: { t: Dict; id: string; admin: string }) {
  const { ev, load } = useEvent(id, true);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  // name → personal token for everyone, loaded from the party itself so the organizer can
  // resend anyone's link at any stage, and open her own group's pick pages.
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const namesKey = ev ? ev.participants.map((p) => p.name).join("\n") : "";
  useEffect(() => {
    if (!namesKey) return setTokens({});
    participantTokens(id, admin).then(setTokens).catch(() => {});
  }, [id, admin, namesKey]);
  const links: Record<string, string> = Object.fromEntries(
    Object.entries(tokens).map(([n, tok]) => [n, `${base()}#/t/${id}.${tok}`])
  );
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [editingDate, setEditingDate] = useState(false);
  const [dateDraft, setDateDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const [selfToken, setSelfToken] = useState(() => localStorage.getItem(selfTokenKey(id)));
  const [selfName, setSelfName] = useState(() => localStorage.getItem(selfNameKey(id)));
  const url = `${base()}#/e/${id}`;

  if (ev === undefined) return <Loading />;
  if (ev === null) return <NotFound t={t} />;

  const text = t.inviteText(ev.name);
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
      await load();
    } catch (e) {
      setErr(errText(t, e));
    }
    setBusy(false);
  };

  const groups = groupParticipants(t, ev.participants);
  // Organizer's own pick page (or, if she isn't playing, the first person she typed in):
  // its group panel lets her pass the phone around everyone she added.
  const firstOfMine = ev.participants.find((p) => p.groupId === ADMIN_GROUP && tokens[p.name]);
  const myPickToken = selfToken ?? (firstOfMine ? tokens[firstOfMine.name] : undefined);

  return (
    <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      <CardHeader>
        <CardTitle>{ev.name || t.adminTitle}</CardTitle>
        {editingDate ? (
          <div className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <DateField t={t} value={dateDraft} onChange={setDateDraft} />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={busy || (dateDraft !== "" && isPast(dateDraft))}
                onClick={() =>
                  act(async () => {
                    await setEventDate(id, admin, toIso(dateDraft));
                    setEditingDate(false);
                  })
                }
              >
                {t.save}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingDate(false)}>
                {t.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDateDraft(ev.date && new Date(ev.date).getTime() > Date.now() ? isoToLocal(ev.date) : "");
              setEditingDate(true);
            }}
            aria-label={t.editDate}
            className="w-fit"
          >
            <Badge variant="secondary" className="hover:bg-secondary/20">
              🗓️ {ev.date ? formatWhen(ev.date, t.locale) : t.addDate}
              <Pencil className="ml-1 h-3 w-3" />
            </Badge>
          </button>
        )}
        {ev.budget && <Badge variant="accent" className="w-fit">💰 {t.budgetLine(ev.budget)}</Badge>}
        {!ev.active && <CardDescription>{t.adminSub}</CardDescription>}
      </CardHeader>
      <CardContent className="gap-6">
        {err && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
            {err}
          </p>
        )}
        {ev.active && (
          // Once picking has started, what matters most comes first: progress, then the
          // organizer's own group's picks, then the backup list of matches.
          <section className="flex flex-col gap-2.5 rounded-2xl bg-muted/60 p-4">
            {ev.drawn ? (
              <p className="text-lg font-extrabold">✅ {t.drawnOk}</p>
            ) : (
              <>
                <p className="font-extrabold">🎴 {t.pickingProgress(ev.pickedCount, ev.participants.length)}</p>
                <div
                  className="h-2 overflow-hidden rounded-full bg-border"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={ev.participants.length}
                  aria-valuenow={ev.pickedCount}
                >
                  <div
                    className="h-full rounded-full bg-secondary transition-all"
                    style={{ width: `${(ev.pickedCount / Math.max(ev.participants.length, 1)) * 100}%` }}
                  />
                </div>
              </>
            )}
            {myPickToken && (
              <Button size="lg" asChild>
                <a href={`#/t/${id}.${myPickToken}`}>{selfToken ? t.openMyLink : t.openGroupPicks}</a>
              </Button>
            )}
            <Button variant="outline" asChild>
              <a href={`#/m/${id}.${admin}`}>{t.reviewMatches}</a>
            </Button>
          </section>
        )}
        {!ev.active && (
          <Step n={1} title={t.stepShareTitle} hint={t.stepShareHint}>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={share}>
                {copied ? t.copied : typeof navigator.share === "function" ? t.shareInvite : t.copyInvite}
              </Button>
              <Button variant="outline" asChild>
                <a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}>
                  {t.whatsapp}
                </a>
              </Button>
            </div>
          </Step>
        )}

        {!ev.active && (
          <Step n={2} title={t.stepSelfTitle} hint={ev.separateGroups ? t.stepSelfHint : t.stepSelfHintMixed}>
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const n = name.trim();
              await act(async () => {
                const r = await addParticipant(id, admin, n);
                setTokens((cur) => ({ ...cur, [n]: r.token }));
              });
              setName("");
              // Keep the keyboard up so the next name can be typed right away.
              nameInput.current?.focus();
            }}
          >
            <div className="flex gap-2">
              <Input
                ref={nameInput}
                value={name}
                onChange={(e) => setName(e.target.value)}
                enterKeyHint="enter"
                placeholder={t.addPersonName}
                aria-label={t.addPersonName}
                autoCapitalize="words"
                maxLength={40}
                className="flex-1"
              />
              <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
                {t.add}
              </Button>
            </div>
          </form>
          </Step>
        )}

        <Step
          n={ev.active ? undefined : 3}
          title={t.stepWhoTitle(ev.participants.length)}
          hint={
            ev.participants.length > 0 ? (
              <>
                {ev.separateGroups ? t.stepWhoHint : t.stepWhoHintMixed}
                <br />
                {t.resendHint}
              </>
            ) : undefined
          }
        >
        {ev.participants.length === 0 && <p className="text-muted-foreground">{t.waitingFor}</p>}
        <GroupedList
          t={t}
          groups={groups}
          keyFor={(p) => p.name}
          renderItem={(p) => {
            const n = p.name;
            const doRemove = () =>
              act(async () => {
                await removePerson(id, admin, n);
                setConfirmRemove(null);
                if (n === selfName) {
                  localStorage.removeItem(selfTokenKey(id));
                  localStorage.removeItem(selfNameKey(id));
                  setSelfToken(null);
                  setSelfName(null);
                }
              });
            if (editing === n) {
              return (
                <form
                  className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-sm shadow-black/[.02]"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const nn = editName.trim();
                    if (!nn || nn === n) {
                      setEditing(null);
                      return;
                    }
                    await act(async () => {
                      await renamePerson(id, admin, n, nn);
                      setEditing(null);
                      if (n === selfName) {
                        localStorage.setItem(selfNameKey(id), nn);
                        setSelfName(nn);
                      }
                    });
                  }}
                >
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label={`${t.rename} ${n}`}
                    autoCapitalize="words"
                    autoFocus
                    maxLength={40}
                    className="flex-1"
                  />
                  <Button type="submit" size="sm" variant="secondary" disabled={busy || !editName.trim()}>
                    {t.save}
                  </Button>
                  <IconAction label={t.cancel} onClick={() => setEditing(null)}>
                    <X className="h-4 w-4" />
                  </IconAction>
                </form>
              );
            }
            if (confirmRemove === n) {
              const mates =
                p.isSelf && p.groupId !== ADMIN_GROUP
                  ? ev.participants.filter((m) => m.groupId === p.groupId && m.name !== n).map((m) => m.name)
                  : [];
              return (
                <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2.5">
                  <p className="text-sm font-semibold">{t.removeWarn(n, mates)}</p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={doRemove}>
                      {t.removeYes}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setConfirmRemove(null);
                        setEditName(n);
                        setEditing(n);
                      }}
                    >
                      ✏️ {t.rename}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              );
            }
            return (
              <PersonRow
                name={n}
                tag={n === selfName ? <Badge variant="accent">{t.youTag}</Badge> : undefined}
                right={
                  <>
                    {ev.active && p.groupId === ADMIN_GROUP && tokens[n] && (
                      <IconAction label={`${t.openForThem} ${n}`} onClick={() => (location.hash = `#/t/${id}.${tokens[n]}`)}>
                        <Ticket className="h-4 w-4" />
                      </IconAction>
                    )}
                    {links[n] && (
                      <IconAction
                        label={`${t.resendLink} ${n}`}
                        onClick={async () => {
                          // Share sheet on phones (WhatsApp, Messages…), copy on desktop.
                          const msg = t.shareText(n, ev.name);
                          if (navigator.share) {
                            try {
                              await navigator.share({ text: msg, url: links[n] });
                              return;
                            } catch (e) {
                              if ((e as Error).name === "AbortError") return;
                            }
                          }
                          try {
                            await navigator.clipboard.writeText(`${msg} ${links[n]}`);
                            setCopiedName(n);
                            setTimeout(() => setCopiedName((c) => (c === n ? null : c)), 1800);
                          } catch {}
                        }}
                      >
                        {copiedName === n ? (
                          <Check className="h-4 w-4" />
                        ) : typeof navigator.share === "function" ? (
                          <Share2 className="h-4 w-4" />
                        ) : (
                          <Link2 className="h-4 w-4" />
                        )}
                      </IconAction>
                    )}
                    {!ev.active && (
                      <IconAction
                        label={`${t.rename} ${n}`}
                        onClick={() => {
                          setConfirmRemove(null);
                          setEditName(n);
                          setEditing(n);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </IconAction>
                    )}
                    {!ev.active && (
                      <IconAction
                        label={`${t.remove} ${n}`}
                        variant="danger"
                        onClick={() => {
                          // Someone who joined (or was added) from their own phone holds a link
                          // we can't hand back — make the organizer confirm before breaking it.
                          if (p.groupId !== ADMIN_GROUP) {
                            setEditing(null);
                            setConfirmRemove(n);
                          } else doRemove();
                        }}
                      >
                        <X className="h-4 w-4" />
                      </IconAction>
                    )}
                  </>
                }
              />
            );
          }}
        />
        </Step>

        {!ev.active && (
          <Step n={4} title={t.stepStartTitle} hint={t.activateHint}>
            {ev.participants.length < 3 ? (
              <p className="text-sm font-semibold text-muted-foreground">{t.minPeopleLeft(3 - ev.participants.length)}</p>
            ) : confirmActivate ? (
              // Activating is one-way: joining closes and the draw is fixed. Ask once.
              <div className="flex flex-col gap-2 rounded-xl border-2 border-primary/30 bg-primary/5 p-3">
                <p className="text-sm font-semibold">{t.activateConfirm(ev.participants.length)}</p>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        await activateEvent(id, admin);
                        setConfirmActivate(false);
                      })
                    }
                  >
                    {t.activateYes}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmActivate(false)}>
                    {t.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="lg" disabled={busy} onClick={() => setConfirmActivate(true)}>
                {t.activateNow}
              </Button>
            )}
          </Step>
        )}
      </CardContent>
    </Card>
  );
}

/** Organizer-only: every match, grouped the same way as the participant list, as a backup
 * in case someone loses their link or never opens it. */
export function Matches({ t, id, admin }: { t: Dict; id: string; admin: string }) {
  const [list, setList] = useState<Allocation[] | null | undefined>(undefined);
  const [notActive, setNotActive] = useState(false);
  // Spoiler gate, asked on every visit: 0 = "are you sure?", 1 = "why?", 2 = show.
  const [gate, setGate] = useState<0 | 1 | 2>(0);
  const adminHref = `#/a/${id}.${admin}`;

  useEffect(() => {
    getAllocations(id, admin)
      .then((r) => setList(r))
      .catch((e) => {
        if (e instanceof Error && e.message === "not_active") setNotActive(true);
        setList(null);
      });
  }, [id, admin]);

  if (list === undefined) return <Loading />;
  if (notActive)
    return (
      <Card>
        <CardContent className="items-center py-10 text-center">
          <div className="text-6xl">⏳</div>
          <h1 className="text-2xl font-extrabold">{t.matchesTitle}</h1>
          <p className="text-muted-foreground">{t.matchesNotActive}</p>
          <Button asChild className="w-full">
            <a href={`#/a/${id}.${admin}`}>{t.backToAdmin}</a>
          </Button>
        </CardContent>
      </Card>
    );
  if (list === null) return <NotFound t={t} />;

  if (gate < 2)
    return (
      <Card className="animate-in fade-in zoom-in-95 duration-300">
        <CardContent className="items-center py-10 text-center">
          <div className="text-6xl">{gate === 0 ? "🙈" : "🤔"}</div>
          {gate === 0 ? (
            <>
              <h1 className="text-2xl font-extrabold">{t.spoilerTitle}</h1>
              <p className="text-muted-foreground">{t.spoilerBody}</p>
              <Button size="lg" className="w-full" asChild>
                <a href={adminHref}>{t.spoilerNo}</a>
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => setGate(1)}>
                {t.spoilerYes}
              </Button>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold">{t.spoilerWhy}</h1>
              <div className="flex w-full flex-col gap-2 text-left">
                {/* Lost links have a better fix that spoils nothing: resend from the organizer page. */}
                <ChoiceRow icon="🔗" title={t.whyLostLink} sub={t.whyLostLinkSub} href={adminHref} />
                <ChoiceRow icon="😬" title={t.whyCurious} sub={t.whyCuriousSub} href={adminHref} />
                <ChoiceRow icon="🧾" title={t.whyNeed} sub={t.whyNeedSub} onClick={() => setGate(2)} />
              </div>
              <Button variant="link" className="mx-auto" asChild>
                <a href={adminHref}>{t.backToAdmin}</a>
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    );

  const groups = groupParticipants(t, list);
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      <CardHeader>
        <CardTitle>{t.matchesTitle}</CardTitle>
        <CardDescription>{t.matchesSub}</CardDescription>
      </CardHeader>
      <CardContent>
        <GroupedList
          t={t}
          groups={groups}
          keyFor={(m) => m.name}
          renderItem={(m) => (
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm shadow-black/[.02]">
              <Avatar name={m.name} className="h-9 w-9 text-sm" />
              <span className="font-semibold">{m.name}</span>
              <span className="text-muted-foreground">→</span>
              <Avatar name={m.receiver} className="h-9 w-9 text-sm" />
              <span className="flex-1 truncate font-bold text-primary">{m.receiver}</span>
              {m.picked && <Check className="h-4 w-4 shrink-0 text-secondary" />}
            </div>
          )}
        />
        <Button variant="ghost" asChild>
          <a href={`#/a/${id}.${admin}`}>{t.backToAdmin}</a>
        </Button>
      </CardContent>
    </Card>
  );
}

/** A tappable answer row: a link (href) or an action (onClick). */
function ChoiceRow({ icon, title, sub, href, onClick }: { icon: string; title: string; sub: string; href?: string; onClick?: () => void }) {
  const cls =
    "flex w-full items-center gap-3 rounded-2xl border-2 border-border bg-card p-3.5 text-left transition hover:border-primary/40 hover:bg-muted active:scale-[.98]";
  const body = (
    <>
      <span className="text-2xl">{icon}</span>
      <span>
        <b className="block">{title}</b>
        <small className="block text-sm text-muted-foreground">{sub}</small>
      </span>
    </>
  );
  return href ? (
    <a href={href} className={cls}>{body}</a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>{body}</button>
  );
}

/** Home-screen dashboard: parties this browser created or joined, with each one's live
 * date and status, soonest first; parties whose date has passed fold away under "Past". */
export function MyEvents({ t }: { t: Dict }) {
  const [parties, setParties] = useState<PartyEntry[]>(() => (cloudEnabled ? listMyParties() : []));
  const [info, setInfo] = useState<Record<string, EventInfo | null>>({});
  const [confirmForget, setConfirmForget] = useState<string | null>(null);
  const keyOf = (p: PartyEntry) => `${p.role}-${p.id}`;
  const doForget = (p: PartyEntry) => {
    forgetParty(p);
    setConfirmForget(null);
    setParties((cur) => cur.filter((x) => keyOf(x) !== keyOf(p)));
  };

  // Live details (date, status, current name) for each saved party, fetched once.
  useEffect(() => {
    const ids = [...new Set(parties.map((p) => p.id))];
    ids.forEach((id) =>
      getEvent(id)
        .then((ev) => setInfo((cur) => ({ ...cur, [id]: ev })))
        .catch(() => {})
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Archived (or deleted) parties read as missing: leave them out of the list entirely.
  // They stay saved on this device, so they show up again if the party is unarchived.
  const shown = parties.filter((p) => info[p.id] !== null);
  if (!cloudEnabled || shown.length === 0) return null;

  const now = Date.now();
  const dateOf = (p: PartyEntry) => {
    const d = info[p.id]?.date;
    return d ? new Date(d).getTime() : null;
  };
  // A party is "past" once its date has gone by (a few hours' grace for the party itself).
  const isPastParty = (p: PartyEntry) => {
    const d = dateOf(p);
    return d !== null && d < now - 6 * 3600e3;
  };
  const upcoming = shown
    .filter((p) => !isPastParty(p))
    .sort((a, b) => {
      const da = dateOf(a), db = dateOf(b);
      if (da !== null && db !== null) return da - db;
      if (da !== null) return -1;
      if (db !== null) return 1;
      return b.at - a.at;
    });
  const past = shown.filter(isPastParty).sort((a, b) => (dateOf(b) ?? 0) - (dateOf(a) ?? 0));

  const row = (p: PartyEntry) => {
    const ev = info[p.id];
    const name = ev?.name || p.name || t.untitled;
    if (confirmForget === keyOf(p))
      return (
        // Forgetting an organizer entry drops the only saved copy of its admin link.
        <li key={keyOf(p)} className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
          <p className="text-sm font-semibold">{t.forgetAdminWarn(name)}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => doForget(p)}>{t.forget}</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmForget(null)}>{t.cancel}</Button>
          </div>
        </li>
      );
    const status =
      !ev ? null : ev.drawn ? (
        <span>✅ {t.statusDone}</span>
      ) : ev.active ? (
        <span className="text-secondary">🎴 {t.statusPicking(ev.pickedCount, ev.participants.length)}</span>
      ) : (
        <span>👥 {t.statusInviting(ev.participants.length)}</span>
      );
    return (
      <li key={keyOf(p)} className="flex items-center gap-1 rounded-xl border border-border bg-card py-1 pl-1 pr-1">
        <a className="flex min-w-0 flex-1 flex-col gap-0.5 px-2.5 py-2" href={p.href}>
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-bold">{name}</span>
            <Badge variant={p.role === "admin" ? "default" : "secondary"} className="shrink-0 px-2 py-0.5 text-[10px]">
              {p.role === "admin" ? t.roleAdmin : t.roleGuest}
            </Badge>
          </span>
          <span className="truncate text-sm font-semibold text-muted-foreground">
            🗓️ {ev?.date ? formatWhenShort(ev.date, t.locale) : ev === undefined ? "…" : t.noDate}
          </span>
          {status && <span className="truncate text-xs font-semibold text-muted-foreground">{status}</span>}
        </a>
        <IconAction
          label={`${t.forget} ${name}`}
          variant="danger"
          onClick={() => (p.role === "admin" ? setConfirmForget(keyOf(p)) : doForget(p))}
        >
          <X className="h-4 w-4" />
        </IconAction>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t.myParties}</h2>
      {upcoming.length > 0 && <ul className="flex flex-col gap-2">{upcoming.map(row)}</ul>}
      {past.length > 0 && (
        <details className="group" open={upcoming.length === 0}>
          <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-bold text-muted-foreground">
            {t.pastParties(past.length)}
            <span className="transition-transform group-open:rotate-180">▾</span>
          </summary>
          <ul className="mt-2 flex flex-col gap-2 opacity-70">{past.map(row)}</ul>
        </details>
      )}
    </div>
  );
}

const joinKey = (id: string) => `ss-join-${id}`;

/** Participant page: join with a name, later see the match. */
/** The three steps an invitee goes through, with the current one highlighted. */
function GuestSteps({ t, step }: { t: Dict; step: 0 | 1 | 2 }) {
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-2 duration-300">
      <CardContent>
        <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t.guestHowTitle}</h2>
        <ol className="grid gap-3">
          {t.guestSteps.map(([icon, title, body], i) => (
            <li
              key={i}
              aria-current={i === step ? "step" : undefined}
              className={cn("flex gap-3 rounded-xl p-2 transition", i === step ? "bg-primary/10" : i < step ? "opacity-50" : "")}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-lg">{i < step ? "✅" : icon}</span>
              <span className="text-left">
                <b className="block">{i + 1}. {title}</b>
                <small className="block text-sm text-muted-foreground">{body}</small>
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

export function Join({ t, id }: { t: Dict; id: string }) {
  const { ev } = useEvent(id);
  const [token, setToken] = useState(() => localStorage.getItem(joinKey(id)));
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (token) return <TokenReveal t={t} id={id} token={token} fromJoin />;
  if (ev === undefined) return <Loading />;
  if (ev === null) return <NotFound t={t} />;
  if (ev.active)
    return (
      <Card>
        <CardContent className="items-center py-10 text-center">
          <div className="text-6xl">🔒</div>
          <h1 className="text-2xl font-extrabold">{ev.name}</h1>
          <p className="text-muted-foreground">{t.alreadyDrawn}</p>
          <p className="rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">{t.alreadyDrawnHint}</p>
        </CardContent>
      </Card>
    );

  const groups = groupParticipants(t, ev.participants);
  return (
    <div className="flex flex-col gap-4">
      <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      <CardHeader>
        <CardTitle>{t.joinTitle(ev.name)}</CardTitle>
        {ev.date && <Badge variant="secondary" className="w-fit">🗓️ {formatWhen(ev.date, t.locale)}</Badge>}
        {ev.budget && <Badge variant="accent" className="w-fit">💰 {t.budgetLine(ev.budget)}</Badge>}
      </CardHeader>
      <CardContent>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setBusy(true);
            setErr("");
            try {
              const r = await joinEvent(id, name);
              localStorage.setItem(joinKey(id), r.token);
              rememberJoin(id, r.token, ev.name);
              setToken(r.token);
            } catch (e2) {
              setErr(errText(t, e2));
            }
            setBusy(false);
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.yourName}
            aria-label={t.yourName}
            autoCapitalize="words"
            maxLength={40}
            className="flex-1"
          />
          <Button type="submit" disabled={busy || !name.trim()}>{t.join}</Button>
        </form>
        <p className="-mt-1 text-sm text-muted-foreground">{t.joinNameHint}</p>
        {err && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{err}</p>}
        {ev.participants.length > 0 && (
          <>
            <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {t.people(ev.participants.length)}
            </div>
            <GroupedList
              t={t}
              groups={groups}
              keyFor={(p) => p.name}
              renderItem={(p) => <PersonRow name={p.name} />}
            />
          </>
        )}
      </CardContent>
      </Card>
      <GuestSteps t={t} step={0} />
    </div>
  );
}

/** Lists groupmates so one phone can be passed around them, instead of needing separate links. */
function GroupPanel({
  t, group, onPick, onCopy, copiedToken,
}: {
  t: Dict;
  group: GroupMate[];
  onPick: (tok: string) => void;
  onCopy: (tok: string) => void;
  copiedToken: string | null;
}) {
  if (group.length === 0) return null;
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-2 duration-300">
      <CardHeader>
        <CardTitle className="text-base">{t.yourGroupTitle}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {group.map((m) => (
            <li key={m.token}>
              <PersonRow
                name={m.name}
                right={
                  <>
                    {m.picked ? (
                      <Button size="xs" variant="secondary" onClick={() => onPick(m.token)}>
                        <Check className="h-3.5 w-3.5" /> {t.openForThem}
                      </Button>
                    ) : (
                      <Button size="xs" variant="secondary" onClick={() => onPick(m.token)}>
                        {t.pickForThem}
                      </Button>
                    )}
                    <IconAction label={`${t.copyLink} ${m.name}`} onClick={() => onCopy(m.token)}>
                      {copiedToken === m.token ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </IconAction>
                  </>
                }
              />
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t.passPhoneHint}</p>
      </CardContent>
    </Card>
  );
}

/** Shows a participant's match from their private token: wait for activation, pick a paper, then reveal.
 * If she added groupmates without a phone (or was added herself), the same phone can be
 * passed to each of them in turn via the group panel below. */
export function TokenReveal({ t, id, token, fromJoin }: { t: Dict; id: string; token: string; fromJoin?: boolean }) {
  const [activeToken, setActiveToken] = useState(token);
  const [me, setMe] = useState<Mine | null | undefined>(undefined);
  const [group, setGroup] = useState<GroupMate[]>([]);
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState("");
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const load = useCallback(() => {
    reveal(id, activeToken).then(setMe).catch(() => setMe((c) => (c === undefined ? null : c)));
    myGroup(id, activeToken).then(setGroup).catch(() => {});
  }, [id, activeToken]);
  useEffect(() => {
    setMe(undefined);
    load();
  }, [load]);

  // While waiting for the organizer to activate, check every few seconds (and as soon as
  // the tab comes back into view) so the pick screen appears on its own.
  const waiting = me != null && !me.active;
  useEffect(() => {
    if (!waiting) return;
    const i = setInterval(load, 5000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(i);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [waiting, load]);

  // System notification when the picking starts while this page sits in the background.
  const [notifyPerm, setNotifyPerm] = useState(notifyPermission);
  const wasActive = useRef<boolean | null>(null);
  useEffect(() => {
    if (!me) return;
    if (wasActive.current === false && me.active && document.visibilityState === "hidden") {
      showNotification(t.notifyTitle(me.event), t.notifyBody(me.giver), `ss-start-${id}`);
    }
    wasActive.current = me.active;
  }, [me, id, t]);
  useEffect(() => {
    wasActive.current = null;
  }, [activeToken]);

  const copyLink = async (tok: string) => {
    try {
      await navigator.clipboard.writeText(`${base()}#/t/${id}.${tok}`);
      setCopiedToken(tok);
      setTimeout(() => setCopiedToken((c) => (c === tok ? null : c)), 1800);
    } catch {}
  };

  if (me === undefined) return <Loading />;
  if (me === null) return <Reveal t={t} p={null} />;

  const switchedAway = activeToken !== token;
  const backButton = switchedAway && (
    <Button variant="link" className="mx-auto" onClick={() => setActiveToken(token)}>
      {t.backToMine}
    </Button>
  );
  const groupPanel = (
    <GroupPanel t={t} group={group} onPick={setActiveToken} onCopy={copyLink} copiedToken={copiedToken} />
  );

  if (me.picked && me.receiver)
    return (
      <div className="flex flex-col gap-4">
        {backButton}
        {/* Keyed by activeToken: switching to a groupmate (or back) must always ask to
            confirm again before showing a name, never reuse whoever last tapped reveal. */}
        <Reveal
          key={activeToken}
          t={t}
          p={{ g: me.giver, r: me.receiver, e: me.event || undefined, b: me.budget || undefined, d: me.date || undefined }}
        />
        {groupPanel}
      </div>
    );

  if (!me.active)
    return (
      <div className="flex flex-col gap-4">
        <Card className="animate-in fade-in zoom-in-95 duration-300">
          <CardContent className="items-center py-10 text-center">
            <div className="text-6xl">⏳</div>
            <h1 className="text-2xl font-extrabold">{t.joinedTitle(me.giver)}</h1>
            {me.event && <Badge variant="secondary" className="w-fit">{me.event}</Badge>}
            {me.date && <Badge variant="secondary" className="w-fit">🗓️ {formatWhen(me.date, t.locale)}</Badge>}
            <p className="text-muted-foreground">{t.waitingActivate}</p>
            {fromJoin && <p className="rounded-full bg-accent/20 px-4 py-2 font-semibold text-accent-foreground">{t.keepPage}</p>}
            {notifyPerm === "default" && (
              <Button
                className="w-full"
                onClick={async () => setNotifyPerm(await enableNotify())}
              >
                🔔 {t.notifyMe}
              </Button>
            )}
            {notifyPerm === "granted" && <p className="text-sm font-semibold text-secondary">🔔 {t.notifyOn}</p>}
            <Button variant="ghost" size="sm" onClick={load}>🔄 {t.refresh}</Button>

            {!showAddGroup ? (
              <Button variant="link" className="mx-auto" onClick={() => setShowAddGroup(true)}>
                {t.addGroupToggle}
              </Button>
            ) : (
              <>
                <form
                  className="flex w-full gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!groupName.trim()) return;
                    const n = groupName.trim();
                    setGroupBusy(true);
                    setErr("");
                    try {
                      await addToGroup(id, activeToken, n);
                      setGroupName("");
                      await load();
                    } catch (e2) {
                      setErr(errText(t, e2));
                    }
                    setGroupBusy(false);
                  }}
                >
                  <Input
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder={t.addPersonName}
                    aria-label={t.addPersonName}
                    autoCapitalize="words"
                    maxLength={40}
                    className="flex-1"
                  />
                  <Button type="submit" variant="secondary" disabled={groupBusy || !groupName.trim()}>{t.add}</Button>
                </form>
                {me.separateGroups && <p className="text-sm text-muted-foreground">{t.excludeHint}</p>}
              </>
            )}
            {err && <p className="w-full rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{err}</p>}
          </CardContent>
        </Card>
        {groupPanel}
        <GuestSteps t={t} step={1} />
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {backButton}
      <Card className="animate-in fade-in zoom-in-95 duration-300">
        <CardContent className="items-center py-8 text-center">
          <h1 className="text-2xl font-extrabold">{t.pickTitle(me.giver)}</h1>
          {me.event && <Badge variant="secondary" className="w-fit">{me.event}</Badge>}
          <p className="text-muted-foreground">{t.pickPrompt}</p>
          <div className="flex flex-wrap justify-center gap-3">
            {Array.from({ length: me.papers }).map((_, i) => (
              <button
                key={i}
                disabled={picking}
                aria-label={t.pickButton}
                onClick={async () => {
                  setPicking(true);
                  setErr("");
                  try {
                    await pickPaper(id, activeToken);
                    await load();
                  } catch (e) {
                    setErr(errText(t, e));
                  }
                  setPicking(false);
                }}
                className="animate-in fade-in zoom-in-50 text-6xl leading-none transition-transform duration-200 hover:-translate-y-1 hover:scale-110 active:scale-95 disabled:opacity-50"
              >
                🎴
              </button>
            ))}
          </div>
          {err && <p className="w-full rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{err}</p>}
        </CardContent>
      </Card>
      {groupPanel}
      <GuestSteps t={t} step={2} />
    </div>
  );
}

import { useEffect, useState } from "react";
import { listAllParties, setArchived, type SuperParty } from "./cloud";
import type { Dict } from "./i18n";
import { formatWhenShort } from "./when";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Hidden super-user page at #/super: not linked from anywhere. The PIN lives only in
// memory (nothing in localStorage/sessionStorage/cookies), so it's asked on every visit.
// Only a salted SHA-256 of the PIN is in the bundle. This is a screen lock, not real
// security: the data itself is readable with the public key (see cloud.ts).
const PIN_HASH = "387aa872cbf48c9a76a037f9a7fc63387e1c065622d986fa9fabe87a789ce2b7";

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function Super({ t }: { t: Dict }) {
  const [unlocked, setUnlocked] = useState(false);
  return unlocked ? <AllParties t={t} /> : <PinGate t={t} onOk={() => setUnlocked(true)} />;
}

function PinGate({ t, onOk }: { t: Dict; onOk: () => void }) {
  const [pin, setPin] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <Card className="mx-auto w-full max-w-md animate-in fade-in duration-300">
      <CardContent className="items-center py-10 text-center">
        <div className="text-5xl">🔒</div>
        <form
          className="flex w-full gap-2"
          autoComplete="off"
          onSubmit={async (e) => {
            e.preventDefault();
            if ((await sha256(`secret-santa-super:${pin}`)) === PIN_HASH) onOk();
            else {
              setBad(true);
              setPin("");
            }
          }}
        >
          <Input
            autoFocus
            type="password"
            inputMode="numeric"
            autoComplete="off"
            name="ss-super-pin"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ""));
              setBad(false);
            }}
            placeholder="PIN"
            aria-label="PIN"
            maxLength={8}
            className="flex-1 text-center tracking-[0.5em]"
          />
          <Button type="submit" disabled={!pin}>OK</Button>
        </form>
        {bad && <p className="text-sm font-semibold text-destructive">{t.suWrongPin}</p>}
      </CardContent>
    </Card>
  );
}

type Person = SuperParty["people"][number];

/** People grouped by who added them: organizer's group first, then each guest group;
 * the leader (the one holding the link) first within each group. */
function groupsOf(people: Person[]): { key: string; members: Person[] }[] {
  const map = new Map<string, Person[]>();
  for (const x of people) map.set(x.group, [...(map.get(x.group) ?? []), x]);
  return [...map.entries()]
    .sort(([a], [b]) => (a === "organizer" ? -1 : b === "organizer" ? 1 : 0))
    .map(([key, members]) => ({ key, members: [...members].sort((a, b) => Number(b.isSelf) - Number(a.isSelf)) }));
}

const pageUrl = (hash: string) => `${location.origin}${location.pathname}${hash}`;

/** Shares the link on phones (share sheet) and copies it elsewhere. Clipboard only, nothing stored. */
function SendLink({
  t, url, text, label, size = "sm",
}: { t: Dict; url: string; text: string; label: string; size?: "sm" | "xs" }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size={size}
      variant="outline"
      title={url}
      onClick={async () => {
        if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
          try {
            await navigator.share({ text, url });
            return;
          } catch (e) {
            if ((e as Error).name === "AbortError") return;
          }
        }
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {}
      }}
    >
      {done ? t.copied : label}
    </Button>
  );
}

function AllParties({ t }: { t: Dict }) {
  const [parties, setParties] = useState<SuperParty[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Parties start collapsed; expand the ones you need (kept across refreshes).
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [showArchived, setShowArchived] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<string | null>(null);
  const archive = async (id: string, archived: boolean) => {
    setArchiving(id);
    setErr("");
    try {
      await setArchived(id, archived);
      setConfirmArchive(null);
      setParties((cur) =>
        cur?.map((p) => (p.id === id ? { ...p, archivedAt: archived ? new Date().toISOString() : null } : p)) ?? cur
      );
    } catch {
      setErr(t.errGeneric);
    }
    setArchiving(null);
  };
  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const load = async () => {
    setBusy(true);
    setErr("");
    try {
      setParties(await listAllParties());
    } catch {
      setErr(t.suLoadErr);
    }
    setBusy(false);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = parties?.filter((p) => !p.archivedAt) ?? null;
  const archivedCount = (parties?.length ?? 0) - (active?.length ?? 0);
  const visible = showArchived ? parties : active;
  const totalPeople = active?.reduce((n, p) => n + p.people.length, 0) ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>{t.suTitle}</CardTitle>
            <CardDescription>
              {active ? t.suSummary(active.length, totalPeople) : t.suLoading}
              {archivedCount > 0 && ` · ${t.suArchivedCount(archivedCount)}`}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={busy}>
              {busy ? t.suLoading : `🔄 ${t.refresh}`}
            </Button>
            {visible && visible.length > 0 &&
              (open.size > 0 ? (
                <Button variant="ghost" onClick={() => setOpen(new Set())}>{t.suCollapseAll}</Button>
              ) : (
                <Button variant="ghost" onClick={() => setOpen(new Set(visible.map((p) => p.id)))}>{t.suExpandAll}</Button>
              ))}
            {archivedCount > 0 && (
              <Button variant="ghost" aria-pressed={showArchived} onClick={() => setShowArchived((v) => !v)}>
                🗄️ {showArchived ? t.suHideArchived : t.suShowArchived(archivedCount)}
              </Button>
            )}
          </div>
        </CardHeader>
        {err && (
          <CardContent>
            <p className="text-sm font-semibold text-destructive">{err}</p>
          </CardContent>
        )}
      </Card>

      {/* One column on phones, two side by side on wide screens; cards size to their content. */}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {visible?.map((p) => (
          <Card key={p.id} className={cn("min-w-0", p.archivedAt && "opacity-75")}>
            <CardHeader
              role="button"
              tabIndex={0}
              aria-expanded={open.has(p.id)}
              onClick={() => toggle(p.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggle(p.id);
                }
              }}
              className="cursor-pointer select-none"
            >
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="min-w-0 break-words text-lg">{p.name || t.untitled}</CardTitle>
                <span
                  className={cn("shrink-0 text-muted-foreground transition-transform", open.has(p.id) && "rotate-180")}
                  aria-hidden
                >
                  ▾
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.archivedAt && <Badge variant="muted">🗄️ {t.suArchived}</Badge>}
                <Badge variant={p.allPicked ? "default" : p.activated ? "accent" : "secondary"}>
                  {p.allPicked ? t.statusDone : p.activated ? t.suPicking : t.suWaiting}
                </Badge>
                {p.date && <Badge variant="secondary">🗓️ {formatWhenShort(p.date, t.locale)}</Badge>}
                {p.budget && <Badge variant="secondary">💰 {p.budget}</Badge>}
                <Badge variant="secondary">👥 {t.people(p.people.length)}</Badge>
              </div>
              <CardDescription className="break-all text-xs">
                {t.suUpdated(formatWhenShort(p.updatedAt, t.locale))} · <span className="font-mono">{p.id}</span>
              </CardDescription>
            </CardHeader>
            {open.has(p.id) && (
              <CardContent>
                {p.archivedAt ? (
                  <div className="flex flex-col gap-2 rounded-xl bg-muted p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted-foreground">
                      {t.suArchivedNote(formatWhenShort(p.archivedAt, t.locale))}
                    </p>
                    <Button size="sm" variant="outline" disabled={archiving === p.id} onClick={() => archive(p.id, false)}>
                      ↩️ {t.suUnarchive}
                    </Button>
                  </div>
                ) : confirmArchive === p.id ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
                    <p className="text-sm font-semibold">{t.suArchiveWarn}</p>
                    <div className="flex gap-2">
                      <Button size="sm" disabled={archiving === p.id} onClick={() => archive(p.id, true)}>
                        {t.suArchiveYes}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(null)}>
                        {t.cancel}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {!p.archivedAt && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button size="sm" variant="outline" asChild>
                    <a href={pageUrl(`#/a/${p.id}.${p.adminToken}`)} target="_blank" rel="noopener noreferrer">
                      🛠️ {t.suOpenAdmin}
                    </a>
                  </Button>
                  <SendLink t={t} url={pageUrl(`#/e/${p.id}`)} text={t.inviteText(p.name)} label={`📨 ${t.copyInvite}`} />
                  {confirmArchive !== p.id && (
                    <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={() => setConfirmArchive(p.id)}>
                      🗄️ {t.suArchive}
                    </Button>
                  )}
                </div>
                )}
                {!p.archivedAt && (
                <p className="truncate rounded-lg bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
                  {pageUrl(`#/e/${p.id}`)}
                </p>
                )}
                {p.people.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.waitingFor}</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {groupsOf(p.people).map((g) => {
                      const leader = g.members.find((x) => x.isSelf);
                      const title =
                        g.key === "organizer" ? t.suOrgGroup : leader ? t.groupOf(leader.name) : t.suNoLeaderGroup;
                      return (
                        <div key={g.key} className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            {title} · {g.members.length}
                            {!leader && g.key !== "organizer" && (
                              <Badge variant="outline" className="border-destructive/40 normal-case text-destructive">
                                ⚠️ {t.suNoLeaderWarn}
                              </Badge>
                            )}
                          </div>
                          <ul className="flex flex-col gap-1.5 text-sm">
                            {g.members.map((x) => (
                              <li
                                key={x.name}
                                className={cn(
                                  // Phones: names on one line, actions wrap under them when tight.
                                  "flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg px-3 py-2",
                                  x.isSelf ? "bg-primary/10 ring-1 ring-primary/30" : "bg-muted"
                                )}
                              >
                                <span className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                                  <span className="min-w-0 truncate font-semibold">
                                    {x.isSelf && <span title={t.suLeaderTitle}>👑 </span>}
                                    {x.name}
                                    {x.isSelf && (
                                      <span className="font-normal text-muted-foreground">
                                        {" "}· {g.key === "organizer" ? t.suOrganizer : t.suLeader}
                                      </span>
                                    )}
                                  </span>
                                  {p.activated && (
                                    <>
                                      <span className="shrink-0 text-muted-foreground">→</span>
                                      <span className="min-w-0 truncate font-semibold text-primary">{x.receiver ?? "—"}</span>
                                      <span className="shrink-0" title={x.picked ? t.suPicked : t.suNotPicked}>
                                        {x.picked ? "✅" : "⏳"}
                                      </span>
                                    </>
                                  )}
                                </span>
                                {!p.archivedAt && (
                                <span className="ml-auto flex shrink-0 gap-1.5">
                                  <SendLink
                                    t={t}
                                    size="xs"
                                    url={pageUrl(`#/t/${p.id}.${x.token}`)}
                                    text={t.shareText(x.name, p.name)}
                                    label="🔗"
                                  />
                                  <Button size="xs" variant="secondary" asChild>
                                    <a href={pageUrl(`#/t/${p.id}.${x.token}`)} target="_blank" rel="noopener noreferrer">
                                      {p.activated && !x.picked ? t.pickForThem : t.openForThem}
                                    </a>
                                  </Button>
                                </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

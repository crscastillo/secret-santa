import { useEffect, useState } from "react";
import { listAllParties, type SuperParty } from "./cloud";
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

export function Super() {
  const [unlocked, setUnlocked] = useState(false);
  return unlocked ? <AllParties /> : <PinGate onOk={() => setUnlocked(true)} />;
}

function PinGate({ onOk }: { onOk: () => void }) {
  const [pin, setPin] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <Card className="animate-in fade-in duration-300">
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
        {bad && <p className="text-sm font-semibold text-destructive">Wrong PIN</p>}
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
function SendLink({ url, text, label, size = "sm" }: { url: string; text: string; label: string; size?: "sm" | "xs" }) {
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
      {done ? "Copied ✓" : label}
    </Button>
  );
}

function AllParties() {
  const [parties, setParties] = useState<SuperParty[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    setErr("");
    try {
      setParties(await listAllParties());
    } catch {
      setErr("Couldn't load parties.");
    }
    setBusy(false);
  };
  useEffect(() => {
    load();
  }, []);

  const totalPeople = parties?.reduce((n, p) => n + p.people.length, 0) ?? 0;
  // Parties start collapsed; expand the ones you need (kept across refreshes).
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>All parties</CardTitle>
          <CardDescription>
            {parties ? `${parties.length} parties · ${totalPeople} people` : "Loading…"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={busy}>
              {busy ? "Loading…" : "🔄 Refresh"}
            </Button>
            {parties && parties.length > 0 && (
              open.size > 0 ? (
                <Button variant="ghost" onClick={() => setOpen(new Set())}>Collapse all</Button>
              ) : (
                <Button variant="ghost" onClick={() => setOpen(new Set(parties.map((p) => p.id)))}>Expand all</Button>
              )
            )}
          </div>
          {err && <p className="text-sm font-semibold text-destructive">{err}</p>}
        </CardContent>
      </Card>

      {parties?.map((p) => (
        <Card key={p.id}>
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
              <CardTitle className="text-lg">{p.name || "Untitled party"}</CardTitle>
              <span
                className={cn("shrink-0 text-muted-foreground transition-transform", open.has(p.id) && "rotate-180")}
                aria-hidden
              >
                ▾
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant={p.allPicked ? "default" : p.activated ? "accent" : "secondary"}>
                {p.allPicked ? "Everyone picked" : p.activated ? "Picking" : "Waiting to activate"}
              </Badge>
              {p.budget && <Badge variant="secondary">💰 {p.budget}</Badge>}
              {p.date && <Badge variant="secondary">🗓️ {new Date(p.date).toLocaleString()}</Badge>}
              <Badge variant="secondary">{p.people.length} people</Badge>
            </div>
            <CardDescription className="text-xs">
              Updated {new Date(p.updatedAt).toLocaleString()} · <span className="font-mono">{p.id}</span>
            </CardDescription>
          </CardHeader>
          {open.has(p.id) && (
          <CardContent>
            <Button size="sm" variant="outline" asChild>
              <a href={pageUrl(`#/a/${p.id}.${p.adminToken}`)} target="_blank" rel="noopener noreferrer">
                🛠️ Open organizer page
              </a>
            </Button>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{pageUrl(`#/e/${p.id}`)}</span>
              <SendLink
                url={pageUrl(`#/e/${p.id}`)}
                text={`🎅 ${p.name ? p.name + ": " : ""}join our Secret Santa!`}
                label="📨 Copy invite link"
              />
            </div>
            {p.people.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one has joined yet.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {groupsOf(p.people).map((g) => {
                  const leader = g.members.find((x) => x.isSelf);
                  const title =
                    g.key === "organizer"
                      ? "Organizer's group"
                      : leader
                        ? `${leader.name}'s group`
                        : "Group with no leader";
                  return (
                    <div key={g.key} className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        {title} · {g.members.length}
                        {!leader && g.key !== "organizer" && (
                          <Badge variant="outline" className="normal-case border-destructive/40 text-destructive">⚠️ nobody holds the group link</Badge>
                        )}
                      </div>
                      <ul className="flex flex-col gap-1.5 text-sm">
                        {g.members.map((x) => (
                          <li
                            key={x.name}
                            className={cn(
                              "flex items-center gap-2 rounded-lg px-3 py-2",
                              x.isSelf ? "bg-primary/10 ring-1 ring-primary/30" : "bg-muted"
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate font-semibold">
                              {x.isSelf && <span title="Group leader (has the link)">👑 </span>}
                              {x.name}
                              {x.isSelf && (
                                <span className="font-normal text-muted-foreground">
                                  {" "}· {g.key === "organizer" ? "organizer" : "leader"}
                                </span>
                              )}
                            </span>
                            {p.activated && (
                              <>
                                <span className="text-muted-foreground">→</span>
                                <span className="min-w-0 flex-1 truncate font-semibold text-primary">{x.receiver ?? "—"}</span>
                                <span title={x.picked ? "Has picked" : "Hasn't picked yet"}>{x.picked ? "✅" : "⏳"}</span>
                              </>
                            )}
                            <SendLink
                              size="xs"
                              url={pageUrl(`#/t/${p.id}.${x.token}`)}
                              text={`🎅 ${p.name ? p.name + ": " : ""}${x.name}, this is your Secret Santa link:`}
                              label="🔗"
                            />
                            <Button size="xs" variant="secondary" asChild>
                              <a href={pageUrl(`#/t/${p.id}.${x.token}`)} target="_blank" rel="noopener noreferrer">
                                {p.activated && !x.picked ? "Pick" : "Open"}
                              </a>
                            </Button>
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
  );
}

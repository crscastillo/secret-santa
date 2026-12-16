import { useCallback, useEffect, useState } from "react";
import type { Dict } from "./i18n";
import { Reveal } from "./Reveal";
import {
  cloudEnabled, createEvent, getEvent, joinEvent, addToGroup, addParticipant, removePerson, activateEvent, reveal, pickPaper,
  myGroup, getAllocations, ADMIN_GROUP, type EventInfo, type Mine, type GroupMate, type ParticipantInfo, type Allocation,
} from "./cloud";
import { listMyParties, rememberEvent, rememberJoin, forgetParty, type PartyEntry } from "./myEvents";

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

/** Button on the home screen: creates a shared event and opens the organizer page. */
export function InviteButton({ t, event, budget, primary }: { t: Dict; event: string; budget: string; primary?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!cloudEnabled) return null;
  return (
    <>
      <button
        className={primary ? "primary" : "ghost invite"}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await createEvent(event, budget);
            rememberEvent(r.id, r.admin_token, event.trim());
            location.hash = `#/a/${r.id}.${r.admin_token}`;
          } catch (e) {
            setErr(errText(t, e));
            setBusy(false);
          }
        }}
      >
        {primary ? "🎁" : "🔗"} {busy ? t.creating : primary ? t.createParty : t.invite}
      </button>
      <p className="muted small">{t.inviteHint}</p>
      {err && <p className="hint">{err}</p>}
    </>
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

function NotFound({ t }: { t: Dict }) {
  return (
    <section className="card center">
      <div className="big">🤔</div>
      <h1>{t.errNotFound}</h1>
      <a className="primary" href="#/">{t.home}</a>
    </section>
  );
}

/** Organizer page: share invite link, watch people join, draw. */
export function Admin({ t, id, admin }: { t: Dict; id: string; admin: string }) {
  const { ev, load } = useEvent(id, true);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [asMe, setAsMe] = useState(false);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [selfToken, setSelfToken] = useState(() => localStorage.getItem(selfTokenKey(id)));
  const [selfName, setSelfName] = useState(() => localStorage.getItem(selfNameKey(id)));
  const url = `${base()}#/e/${id}`;

  if (ev === undefined) return <section className="card center"><div className="big">🎁</div></section>;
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

  return (
    <section className="card">
      <h1>{ev.name || t.adminTitle}</h1>
      <p className="muted">{t.adminSub}</p>
      <button className="primary" onClick={share}>
        {copied ? t.copied : typeof navigator.share === "function" ? t.shareInvite : t.copyInvite}
      </button>
      <a
        className="ghost"
        target="_blank"
        rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
      >
        {t.whatsapp}
      </a>

      {!ev.active && (
        <form
          className="add"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const n = name.trim();
            const markAsMe = asMe && !ev.hasOrganizer;
            await act(async () => {
              const r = await addParticipant(id, admin, n, markAsMe);
              setLinks((cur) => ({ ...cur, [n]: `${base()}#/t/${r.token}` }));
              if (markAsMe) {
                localStorage.setItem(selfTokenKey(id), r.token);
                localStorage.setItem(selfNameKey(id), n);
                setSelfToken(r.token);
                setSelfName(n);
              }
            });
            setName("");
            setAsMe(false);
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.addPersonName}
            aria-label={t.addPersonName}
            autoCapitalize="words"
            maxLength={40}
          />
          <button type="submit" disabled={busy || !name.trim()}>{t.add}</button>
          {!ev.hasOrganizer && !selfToken && (
            <label className="check">
              <input type="checkbox" checked={asMe} onChange={(e) => setAsMe(e.target.checked)} />
              {t.addMeToo}
            </label>
          )}
        </form>
      )}

      <div className="count">{t.people(ev.participants.length)}</div>
      {ev.participants.length === 0 && <p className="muted">{t.waitingFor}</p>}
      {(() => {
        const groups = groupParticipants(t, ev.participants);
        return groups.map((g) => (
          <div className="group-block" key={g.groupId}>
            {groups.length > 1 && <div className="subhead">{g.label}</div>}
            <ul className="chips">
              {g.members.map((p) => {
                const n = p.name;
                return (
                  <li key={n}>
                    {n}
                    {n === selfName && <span className="you-tag">{t.youTag}</span>}
                    {links[n] && (
                      <button
                        aria-label={`${t.copyLink} ${n}`}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(links[n]);
                            setCopiedName(n);
                            setTimeout(() => setCopiedName((c) => (c === n ? null : c)), 1800);
                          } catch {}
                        }}
                      >
                        {copiedName === n ? "✓" : "🔗"}
                      </button>
                    )}
                    {!ev.active && (
                      <button
                        aria-label={`${t.remove} ${n}`}
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            await removePerson(id, admin, n);
                            setLinks((cur) => {
                              const { [n]: _drop, ...rest } = cur;
                              return rest;
                            });
                            if (n === selfName) {
                              localStorage.removeItem(selfTokenKey(id));
                              localStorage.removeItem(selfNameKey(id));
                              setSelfToken(null);
                              setSelfName(null);
                            }
                          })
                        }
                      >
                        ×
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ));
      })()}
      {Object.keys(links).length > 0 && <p className="muted small">{t.manualLinkHint}</p>}

      {err && <p className="hint">{err}</p>}
      {ev.drawn ? (
        <p className="pill">✅ {t.drawnOk}</p>
      ) : ev.active ? (
        <p className="pill">🎴 {t.pickingProgress(ev.pickedCount, ev.participants.length)}</p>
      ) : (
        <>
          {ev.participants.length < 3 && <p className="hint">{t.minPeople}</p>}
          <button
            className="primary"
            disabled={busy || ev.participants.length < 3}
            onClick={() => act(() => activateEvent(id, admin))}
          >
            {t.activateNow}
          </button>
          <p className="muted small">{t.activateHint}</p>
          {selfToken && <p className="muted small">{t.excludeHint}</p>}
        </>
      )}
      {selfToken && (
        <a className="ghost" href={`#/t/${selfToken}`}>
          {t.openMyLink}
        </a>
      )}
      {ev.active && (
        <a className="ghost" href={`#/m/${id}.${admin}`}>
          {t.reviewMatches}
        </a>
      )}
    </section>
  );
}

/** Organizer-only: every match, grouped the same way as the participant list, as a backup
 * in case someone loses their link or never opens it. */
export function Matches({ t, id, admin }: { t: Dict; id: string; admin: string }) {
  const [list, setList] = useState<Allocation[] | null | undefined>(undefined);
  const [notActive, setNotActive] = useState(false);

  useEffect(() => {
    getAllocations(id, admin)
      .then((r) => setList(r))
      .catch((e) => {
        if (e instanceof Error && e.message === "not_active") setNotActive(true);
        setList(null);
      });
  }, [id, admin]);

  if (list === undefined) return <section className="card center"><div className="big">🎁</div></section>;
  if (notActive)
    return (
      <section className="card center">
        <div className="big">⏳</div>
        <h1>{t.matchesTitle}</h1>
        <p className="muted">{t.matchesNotActive}</p>
        <a className="primary" href={`#/a/${id}.${admin}`}>{t.backToAdmin}</a>
      </section>
    );
  if (list === null) return <NotFound t={t} />;

  const groups = groupParticipants(t, list);
  return (
    <section className="card">
      <h1>{t.matchesTitle}</h1>
      <p className="muted">{t.matchesSub}</p>
      {groups.map((g) => (
        <div className="group-block" key={g.groupId}>
          {groups.length > 1 && <div className="subhead">{g.label}</div>}
          <ul className="alloc-list">
            {g.members.map((m) => (
              <li key={m.name}>
                <span className="alloc-giver">{m.name}</span>
                <span className="alloc-arrow">→</span>
                <span className="alloc-receiver">{m.receiver}</span>
                {m.picked && <span className="you-tag">✓</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <a className="ghost" href={`#/a/${id}.${admin}`}>{t.backToAdmin}</a>
    </section>
  );
}

/** Home-screen dashboard: parties this browser created or joined. */
export function MyEvents({ t }: { t: Dict }) {
  const [parties, setParties] = useState<PartyEntry[]>(() => (cloudEnabled ? listMyParties() : []));
  if (!cloudEnabled || parties.length === 0) return null;
  return (
    <div className="my-events">
      <h2 className="subhead">{t.myParties}</h2>
      <ul className="party-list">
        {parties.map((p) => (
          <li key={`${p.role}-${p.id}`} className="party-row">
            <a className="party-link" href={p.href}>
              <span className={`role-badge ${p.role}`}>{p.role === "admin" ? t.roleAdmin : t.roleGuest}</span>
              <span className="party-name">{p.name || t.untitled}</span>
            </a>
            <button
              className="party-remove"
              aria-label={`${t.forget} ${p.name}`}
              onClick={() => setParties((cur) => { forgetParty(p); return cur.filter((x) => !(x.role === p.role && x.id === p.id)); })}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const joinKey = (id: string) => `ss-join-${id}`;

/** Participant page: join with a name, later see the match. */
export function Join({ t, id }: { t: Dict; id: string }) {
  const { ev } = useEvent(id);
  const [token, setToken] = useState(() => localStorage.getItem(joinKey(id)));
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (token) return <TokenReveal t={t} token={token} fromJoin />;
  if (ev === undefined) return <section className="card center"><div className="big">🎁</div></section>;
  if (ev === null) return <NotFound t={t} />;
  if (ev.active)
    return (
      <section className="card center">
        <div className="big">🔒</div>
        <h1>{ev.name}</h1>
        <p className="muted">{t.alreadyDrawn}</p>
      </section>
    );

  return (
    <section className="card">
      <h1>{t.joinTitle(ev.name)}</h1>
      {ev.budget && <p className="pill">💰 {t.budgetLine(ev.budget)}</p>}
      <form
        className="add"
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
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.yourName}
          aria-label={t.yourName}
          autoCapitalize="words"
          maxLength={40}
        />
        <button type="submit" disabled={busy || !name.trim()}>{t.join}</button>
      </form>
      {err && <p className="hint">{err}</p>}
      {ev.participants.length > 0 && (
        <>
          <div className="count">{t.people(ev.participants.length)}</div>
          {(() => {
            const groups = groupParticipants(t, ev.participants);
            return groups.map((g) => (
              <div className="group-block" key={g.groupId}>
                {groups.length > 1 && <div className="subhead">{g.label}</div>}
                <ul className="chips readonly">
                  {g.members.map((p) => <li key={p.name}>{p.name}</li>)}
                </ul>
              </div>
            ));
          })()}
        </>
      )}
    </section>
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
    <section className="card">
      <h2 className="subhead">{t.yourGroupTitle}</h2>
      <ul className="chips readonly">
        {group.map((m) => (
          <li key={m.token}>
            {m.name}
            {m.picked ? (
              <span className="you-tag">✓</span>
            ) : (
              <button className="text" onClick={() => onPick(m.token)}>{t.pickForThem}</button>
            )}
            <button aria-label={`${t.copyLink} ${m.name}`} onClick={() => onCopy(m.token)}>
              {copiedToken === m.token ? "✓" : "🔗"}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">{t.passPhoneHint}</p>
    </section>
  );
}

/** Shows a participant's match from their private token: wait for activation, pick a paper, then reveal.
 * If she added groupmates without a phone (or was added herself), the same phone can be
 * passed to each of them in turn via the group panel below. */
export function TokenReveal({ t, token, fromJoin }: { t: Dict; token: string; fromJoin?: boolean }) {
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
    reveal(activeToken).then(setMe).catch(() => setMe((c) => (c === undefined ? null : c)));
    myGroup(activeToken).then(setGroup).catch(() => {});
  }, [activeToken]);
  useEffect(() => {
    setMe(undefined);
    load();
  }, [load]);

  const copyLink = async (tok: string) => {
    try {
      await navigator.clipboard.writeText(`${base()}#/t/${tok}`);
      setCopiedToken(tok);
      setTimeout(() => setCopiedToken((c) => (c === tok ? null : c)), 1800);
    } catch {}
  };

  if (me === undefined) return <section className="card center"><div className="big">🎁</div></section>;
  if (me === null) return <Reveal t={t} p={null} />;

  const switchedAway = activeToken !== token;
  const backButton = switchedAway && (
    <button className="ghost link center" onClick={() => setActiveToken(token)}>
      {t.backToMine}
    </button>
  );
  const groupPanel = (
    <GroupPanel t={t} group={group} onPick={setActiveToken} onCopy={copyLink} copiedToken={copiedToken} />
  );

  if (me.picked && me.receiver)
    return (
      <>
        {backButton}
        <Reveal t={t} p={{ g: me.giver, r: me.receiver, e: me.event || undefined, b: me.budget || undefined }} />
        {groupPanel}
      </>
    );

  if (!me.active)
    return (
      <>
        <section className="card center">
          <div className="big">⏳</div>
          <h1>{t.joinedTitle(me.giver)}</h1>
          {me.event && <div className="progress">{me.event}</div>}
          <p className="muted">{t.waitingActivate}</p>
          {fromJoin && <p className="pill">{t.keepPage}</p>}
          <button className="primary" onClick={load}>{t.refresh}</button>

          {!showAddGroup ? (
            <button className="ghost link center" onClick={() => setShowAddGroup(true)}>
              {t.addGroupToggle}
            </button>
          ) : (
            <>
              <form
                className="add"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!groupName.trim()) return;
                  const n = groupName.trim();
                  setGroupBusy(true);
                  setErr("");
                  try {
                    await addToGroup(me.eventId, activeToken, n);
                    setGroupName("");
                    await load();
                  } catch (e2) {
                    setErr(errText(t, e2));
                  }
                  setGroupBusy(false);
                }}
              >
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder={t.addPersonName}
                  aria-label={t.addPersonName}
                  autoCapitalize="words"
                  maxLength={40}
                />
                <button type="submit" disabled={groupBusy || !groupName.trim()}>{t.add}</button>
              </form>
              <p className="muted small">{t.excludeHint}</p>
            </>
          )}
          {err && <p className="hint">{err}</p>}
        </section>
        {groupPanel}
      </>
    );

  return (
    <>
      {backButton}
      <section className="card center">
        <h1>{t.pickTitle(me.giver)}</h1>
        {me.event && <div className="progress">{me.event}</div>}
        <p className="muted">{t.pickPrompt}</p>
        <div className="papers">
          {Array.from({ length: me.papers }).map((_, i) => (
            <button
              key={i}
              className="paper"
              disabled={picking}
              aria-label={t.pickButton}
              onClick={async () => {
                setPicking(true);
                setErr("");
                try {
                  await pickPaper(activeToken);
                  await load();
                } catch (e) {
                  setErr(errText(t, e));
                }
                setPicking(false);
              }}
            >
              🎴
            </button>
          ))}
        </div>
        {err && <p className="hint">{err}</p>}
      </section>
      {groupPanel}
    </>
  );
}

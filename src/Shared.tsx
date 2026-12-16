import { useCallback, useEffect, useState } from "react";
import type { Dict } from "./i18n";
import { Reveal } from "./Reveal";
import {
  cloudEnabled, createEvent, getEvent, joinEvent, removePerson, drawEvent, reveal,
  type EventInfo, type Mine,
} from "./cloud";
import { listMyParties, rememberEvent, rememberJoin, forgetParty, type PartyEntry } from "./myEvents";

function errText(t: Dict, e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  if (m === "name_taken") return t.errNameTaken;
  if (m === "already_drawn") return t.errDrawn;
  if (m === "full") return t.errFull;
  if (m === "not_found") return t.errNotFound;
  if (m === "too_few") return t.errTooFew;
  return t.errGeneric;
}

const base = () => `${location.origin}${location.pathname}`;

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

      <div className="count">{t.people(ev.participants.length)}</div>
      {ev.participants.length === 0 && <p className="muted">{t.waitingFor}</p>}
      <ul className="chips">
        {ev.participants.map((n) => (
          <li key={n}>
            {n}
            {!ev.drawn && (
              <button aria-label={`${t.remove} ${n}`} disabled={busy} onClick={() => act(() => removePerson(id, admin, n))}>
                ×
              </button>
            )}
          </li>
        ))}
      </ul>

      {err && <p className="hint">{err}</p>}
      {ev.drawn ? (
        <p className="pill">✅ {t.drawnOk}</p>
      ) : (
        <>
          {ev.participants.length < 3 && <p className="hint">{t.minPeople}</p>}
          <button
            className="primary"
            disabled={busy || ev.participants.length < 3}
            onClick={() => act(() => drawEvent(id, admin))}
          >
            {t.drawNow}
          </button>
        </>
      )}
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
  if (ev.drawn)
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
          <ul className="chips readonly">
            {ev.participants.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}

/** Shows a participant's match from their private token (or "not drawn yet"). */
export function TokenReveal({ t, token, fromJoin }: { t: Dict; token: string; fromJoin?: boolean }) {
  const [me, setMe] = useState<Mine | null | undefined>(undefined);
  const load = useCallback(() => reveal(token).then(setMe).catch(() => setMe((c) => (c === undefined ? null : c))), [token]);
  useEffect(() => {
    load();
  }, [load]);

  if (me === undefined) return <section className="card center"><div className="big">🎁</div></section>;
  if (me === null) return <Reveal t={t} p={null} />;
  if (!me.drawn || !me.receiver)
    return (
      <section className="card center">
        <div className="big">⏳</div>
        <h1>{t.joinedTitle(me.giver)}</h1>
        {me.event && <div className="progress">{me.event}</div>}
        <p className="muted">{t.notDrawn}</p>
        {fromJoin && <p className="pill">{t.keepPage}</p>}
        <button className="primary" onClick={load}>{t.refresh}</button>
      </section>
    );
  return <Reveal t={t} p={{ g: me.giver, r: me.receiver, e: me.event || undefined, b: me.budget || undefined }} />;
}

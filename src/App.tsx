import { useEffect, useMemo, useState } from "react";
import { dict, detectLang, saveLang, type Lang, type Dict } from "./i18n";
import { draw, encode, decode, type Payload } from "./draw";

type Screen = "setup" | "result" | "phone" | "links";
const STORE = "ss-draft";

function readHash(): Payload | null | undefined {
  const m = location.hash.match(/^#\/r\/(.+)$/);
  if (!m) return undefined; // not a reveal link
  return decode(m[1]);
}

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang);
  const t = dict[lang] as Dict;
  const [reveal, setReveal] = useState(readHash);

  useEffect(() => saveLang(lang), [lang]);
  useEffect(() => {
    const on = () => setReveal(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <div className="app">
      <header>
        <a className="brand" href="#/" onClick={() => setReveal(undefined)}>
          🎅 {t.title}
        </a>
        <button className="lang" onClick={() => setLang(lang === "en" ? "es" : "en")}>
          {t.lang}
        </button>
      </header>
      <main>
        {reveal === undefined ? <Organizer t={t} /> : <Reveal t={t} p={reveal} />}
      </main>
      <Snow />
    </div>
  );
}

/* ---------------- Organizer ---------------- */

function Organizer({ t }: { t: Dict }) {
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(STORE) || "{}");
    } catch {
      return {};
    }
  }, []);
  const [names, setNames] = useState<string[]>(saved.names ?? []);
  const [event, setEvent] = useState<string>(saved.event ?? "");
  const [budget, setBudget] = useState<string>(saved.budget ?? "");
  const [input, setInput] = useState("");
  const [screen, setScreen] = useState<Screen>("setup");
  const [pairs, setPairs] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ names, event, budget }));
    } catch {}
  }, [names, event, budget]);

  const add = () => {
    // allow pasting several names separated by commas / new lines
    const parts = input.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    setNames((cur) => {
      const next = [...cur];
      for (const p of parts) if (!next.some((n) => n.toLowerCase() === p.toLowerCase())) next.push(p);
      return next;
    });
    setInput("");
  };

  const doDraw = () => {
    setPairs(draw(names));
    setScreen("result");
  };

  if (screen === "phone")
    return <PhoneMode t={t} names={names} pairs={pairs} onDone={() => setScreen("result")} />;
  if (screen === "links")
    return <Links t={t} names={names} pairs={pairs} event={event} budget={budget} onBack={() => setScreen("result")} />;

  if (screen === "result")
    return (
      <section className="card">
        <h1>{t.resultTitle}</h1>
        <p className="muted">{t.resultSub}</p>
        <button className="choice" onClick={() => setScreen("phone")}>
          <span className="ico">📱</span>
          <span>
            <b>{t.modePhone}</b>
            <small>{t.modePhoneSub}</small>
          </span>
        </button>
        <button className="choice" onClick={() => setScreen("links")}>
          <span className="ico">🔗</span>
          <span>
            <b>{t.modeLinks}</b>
            <small>{t.modeLinksSub}</small>
          </span>
        </button>
        <div className="row">
          <button className="ghost" onClick={() => setScreen("setup")}>← {t.back}</button>
          <button className="ghost" onClick={doDraw}>🔄 {t.redraw}</button>
        </div>
      </section>
    );

  return (
    <section className="card">
      <h1>{t.title}</h1>
      <p className="muted">{t.tagline}</p>

      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.addName}
          aria-label={t.addName}
          enterKeyHint="done"
          autoCapitalize="words"
          maxLength={40}
        />
        <button type="submit" disabled={!input.trim()}>
          {t.add}
        </button>
      </form>

      {names.length > 0 && (
        <>
          <div className="count">{t.people(names.length)}</div>
          <ul className="chips">
            {names.map((n) => (
              <li key={n}>
                {n}
                <button aria-label={`${t.remove} ${n}`} onClick={() => setNames(names.filter((x) => x !== n))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="opts">
        <label>
          {t.eventName}
          <input value={event} onChange={(e) => setEvent(e.target.value)} placeholder={t.eventPlaceholder} maxLength={50} />
        </label>
        <label>
          {t.budget}
          <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder={t.budgetPlaceholder} maxLength={20} />
        </label>
      </div>

      {names.length < 3 && <p className="hint">{t.minPeople}</p>}
      <button className="primary" disabled={names.length < 3} onClick={doDraw}>
        {t.draw}
      </button>
      {names.length > 0 && (
        <button className="ghost" onClick={() => setNames([])}>
          {t.clear}
        </button>
      )}
    </section>
  );
}

/* ---------------- Pass the phone ---------------- */

function PhoneMode({
  t,
  names,
  pairs,
  onDone,
}: {
  t: Dict;
  names: string[];
  pairs: Record<string, string>;
  onDone: () => void;
}) {
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [ready, setReady] = useState(false);

  if (i >= names.length)
    return (
      <section className="card center">
        <div className="big">🎉</div>
        <h1>{t.done}</h1>
        <p className="muted">{t.doneSub}</p>
        <button className="primary" onClick={onDone}>
          {t.back}
        </button>
      </section>
    );

  const name = names[i];
  const next = names[i + 1];

  return (
    <section className="card center">
      <div className="progress">
        {i + 1} / {names.length}
      </div>
      {!ready ? (
        <>
          <h1>{t.passTitle(name)}</h1>
          <p className="muted">{t.passHint}</p>
          <button className="primary" onClick={() => setReady(true)}>
            {t.imReady}
            {name}
          </button>
        </>
      ) : !shown ? (
        <>
          <h1>{t.hello(name)}</h1>
          <button className="gift" onClick={() => setShown(true)} aria-label={t.tapReveal}>
            🎁
          </button>
          <p className="muted">{t.tapReveal}</p>
        </>
      ) : (
        <>
          <p className="muted">{t.youGot}</p>
          <div className="target">{pairs[name]}</div>
          <p className="muted">{t.keepSecret}</p>
          <button
            className="primary"
            onClick={() => {
              setShown(false);
              setReady(false);
              setI(i + 1);
            }}
          >
            {next ? t.next(next) : t.hide}
          </button>
        </>
      )}
    </section>
  );
}

/* ---------------- Share links ---------------- */

function Links({
  t,
  names,
  pairs,
  event,
  budget,
  onBack,
}: {
  t: Dict;
  names: string[];
  pairs: Record<string, string>;
  event: string;
  budget: string;
  onBack: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const link = (n: string) =>
    `${location.origin}${location.pathname}#/r/${encode({
      g: n,
      r: pairs[n],
      e: event.trim() || undefined,
      b: budget.trim() || undefined,
    })}`;
  const text = (n: string) => t.shareText(n, event.trim());

  const share = async (n: string) => {
    const url = link(n);
    if (navigator.share) {
      try {
        await navigator.share({ text: text(n), url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    copy(n);
  };
  const copy = async (n: string) => {
    try {
      await navigator.clipboard.writeText(`${text(n)} ${link(n)}`);
      setCopied(n);
      setTimeout(() => setCopied((c) => (c === n ? null : c)), 1800);
    } catch {}
  };

  return (
    <section className="card">
      <h1>{t.modeLinks}</h1>
      <p className="hint">⚠️ {t.shareWarn}</p>
      <ul className="links">
        {names.map((n) => (
          <li key={n}>
            <span className="who">{t.shareFor(n)}</span>
            <div className="acts">
              <button className="primary sm" onClick={() => share(n)}>
                {t.share}
              </button>
              <button className="ghost sm" onClick={() => copy(n)}>
                {copied === n ? t.copied : t.copy}
              </button>
              <a
                className="ghost sm"
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`${text(n)} ${link(n)}`)}`}
              >
                {t.whatsapp}
              </a>
            </div>
          </li>
        ))}
      </ul>
      <button className="ghost" onClick={onBack}>
        ← {t.back}
      </button>
    </section>
  );
}

/* ---------------- Recipient reveal ---------------- */

function Reveal({ t, p }: { t: Dict; p: Payload | null }) {
  const [shown, setShown] = useState(false);

  if (!p)
    return (
      <section className="card center">
        <div className="big">🤔</div>
        <h1>{t.badLink}</h1>
        <p className="muted">{t.badLinkSub}</p>
        <a className="primary" href="#/">{t.home}</a>
      </section>
    );

  return (
    <section className="card center">
      {p.e && <div className="progress">{p.e}</div>}
      <h1>{t.hello(p.g)}</h1>
      {!shown ? (
        <>
          <p className="muted">{t.revealIntro}</p>
          <button className="gift" onClick={() => setShown(true)} aria-label={t.tapReveal}>
            🎁
          </button>
          <p className="muted">{t.tapReveal}</p>
        </>
      ) : (
        <>
          <p className="muted">{t.youGot}</p>
          <div className="target">{p.r}</div>
          {p.b && <p className="pill">💰 {t.budgetLine(p.b)}</p>}
          <p className="muted">{t.keepSecret}</p>
        </>
      )}
      <a className="ghost link" href="#/" onClick={() => location.reload()}>
        {t.makeOwn}
      </a>
    </section>
  );
}

function Snow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        left: (i * 73) % 100,
        delay: (i * 1.3) % 9,
        dur: 9 + ((i * 7) % 8),
        size: 10 + ((i * 5) % 12),
      })),
    []
  );
  return (
    <div className="snow" aria-hidden>
      {flakes.map((f, i) => (
        <span
          key={i}
          style={{ left: `${f.left}%`, animationDelay: `-${f.delay}s`, animationDuration: `${f.dur}s`, fontSize: f.size }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Analytics, type BeforeSend } from "@vercel/analytics/react";
import { dict, detectLang, saveLang, type Lang, type Dict } from "./i18n";
import { draw, encode, decode, type Payload } from "./draw";
import { Reveal } from "./Reveal";
import { Super } from "./Super";
import { Join, Admin, Matches, TokenReveal, InviteButton, MyEvents } from "./Shared";
import { cloudEnabled } from "./cloud";
import { listMyParties } from "./myEvents";
import { currencyOptions, currencySymbol, formatBudget } from "./currency";
import { toIso, nowLocalInput } from "./when";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Screen = "setup" | "result" | "phone" | "links";
const STORE = "ss-draft";

type Route =
  | { k: "home" }
  | { k: "local"; p: Payload | null }
  | { k: "join"; id: string }
  | { k: "admin"; id: string; admin: string }
  | { k: "matches"; id: string; admin: string }
  | { k: "token"; id: string; token: string }
  | { k: "super" };

function readRoute(): Route {
  const h = location.hash;
  if (h === "#/super") return { k: "super" };
  let m = h.match(/^#\/r\/(.+)$/);
  if (m) return { k: "local", p: decode(m[1]) };
  m = h.match(/^#\/e\/([\w-]+)$/);
  if (m) return { k: "join", id: m[1] };
  m = h.match(/^#\/a\/([\w-]+)\.([\w-]+)$/);
  if (m) return { k: "admin", id: m[1], admin: m[2] };
  m = h.match(/^#\/m\/([\w-]+)\.([\w-]+)$/);
  if (m) return { k: "matches", id: m[1], admin: m[2] };
  m = h.match(/^#\/t\/([\w-]+)\.([\w-]+)$/);
  if (m) return { k: "token", id: m[1], token: m[2] };
  return { k: "home" };
}

// Page names for analytics. Never include ids or tokens from the hash: anyone holding
// a token link can see a match or run a party.
const ROUTE_PATH: Record<Route["k"], string> = {
  home: "/",
  local: "/reveal",
  join: "/join",
  admin: "/admin",
  matches: "/matches",
  token: "/pick",
  super: "/super",
};

// The tracking script reports the full URL; drop the hash (it holds the tokens) and
// keep only the token-free page name.
const stripTokens: BeforeSend = (event) => {
  const page = ROUTE_PATH[readRoute().k];
  return { ...event, url: `${location.origin}${page}` };
};

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang);
  const t = dict[lang] as Dict;
  const [route, setRoute] = useState<Route>(readRoute);

  // On #/super nothing is written to the browser, not even the language choice.
  useEffect(() => {
    if (route.k === "super") document.documentElement.lang = lang;
    else saveLang(lang);
  }, [lang, route.k]);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <div className="relative isolate min-h-dvh bg-gradient-to-b from-primary via-primary to-muted bg-fixed">
      <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[280px] opacity-50" aria-hidden />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-10" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <header className="flex h-16 items-center justify-between">
          <a
            className="flex items-center gap-1.5 text-xl font-extrabold text-primary-foreground drop-shadow-sm"
            href="#/"
            onClick={() => setRoute({ k: "home" })}
          >
            🎅 {t.title}
          </a>
          <div
            role="radiogroup"
            aria-label="Language / Idioma"
            className="flex items-center gap-0.5 rounded-full bg-white/20 p-1 backdrop-blur"
          >
            <span className="pl-1.5 pr-0.5 text-sm" aria-hidden>🌐</span>
            {(["en", "es"] as const).map((l) => (
              <button
                key={l}
                role="radio"
                aria-checked={lang === l}
                aria-label={l === "en" ? "English" : "Español"}
                onClick={() => setLang(l)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm font-bold transition active:scale-95",
                  lang === l
                    ? "bg-white text-primary shadow-sm"
                    : "text-primary-foreground hover:bg-white/20"
                )}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-5">
          {route.k === "home" && <Organizer t={t} />}
          {route.k === "local" && <Reveal t={t} p={route.p} />}
          {route.k === "join" && <Join t={t} id={route.id} />}
          {route.k === "admin" && <Admin t={t} id={route.id} admin={route.admin} />}
          {route.k === "matches" && <Matches t={t} id={route.id} admin={route.admin} />}
          {route.k === "token" && <TokenReveal t={t} id={route.id} token={route.token} />}
          {route.k === "super" && <Super />}
        </main>
        <footer className="pt-4 text-center text-xs text-muted-foreground">
          {t.devBy}{" "}
          <a
            className="font-semibold underline-offset-2 hover:underline"
            href="https://fusiongridhq.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            Fusion Grid
          </a>
        </footer>
      </div>
      <Snow />
      <Analytics route={ROUTE_PATH[route.k]} path={ROUTE_PATH[route.k]} beforeSend={stripTokens} />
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
  const currencies = useMemo(currencyOptions, []);
  const [amount, setAmount] = useState<string>(saved.amount ?? "");
  const [currency, setCurrency] = useState<string>(
    currencies.includes(saved.currency) ? saved.currency : currencies[currencies.length - 1]
  );
  const budget = formatBudget(amount, currency);
  const [when, setWhen] = useState<string>(saved.when ?? "");
  const date = toIso(when);
  const [separateGroups, setSeparateGroups] = useState(true);
  const [input, setInput] = useState("");
  const [screen, setScreen] = useState<Screen>("setup");
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [showLocal, setShowLocal] = useState(!cloudEnabled);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ names, event, amount, currency, when }));
    } catch {}
  }, [names, event, amount, currency, when]);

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
    return <Links t={t} names={names} pairs={pairs} event={event} budget={budget} date={date} onBack={() => setScreen("result")} />;

  if (screen === "result")
    return (
      <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
        <CardHeader>
          <CardTitle>{t.resultTitle}</CardTitle>
          <CardDescription>{t.resultSub}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChoiceButton icon="📱" title={t.modePhone} subtitle={t.modePhoneSub} onClick={() => setScreen("phone")} />
          <ChoiceButton icon="🔗" title={t.modeLinks} subtitle={t.modeLinksSub} onClick={() => setScreen("links")} />
          <div className="flex justify-between pt-2">
            <Button variant="ghost" onClick={() => setScreen("setup")}>← {t.back}</Button>
            <Button variant="ghost" onClick={doDraw}>🔄 {t.redraw}</Button>
          </div>
        </CardContent>
      </Card>
    );

  return (
    <>
      <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
        <CardHeader>
          <CardTitle className="text-3xl">{t.title}</CardTitle>
          <CardDescription className="text-base">{t.tagline}</CardDescription>
        </CardHeader>
        <CardContent>
          {cloudEnabled && (
            <>
              <MyEvents t={t} />
              {!showCreate ? (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => {
                    setEvent("");
                    setAmount("");
                    setWhen("");
                    setSeparateGroups(true);
                    setShowCreate(true);
                    setShowLocal(false);
                  }}
                >
                  ➕ {t.startParty}
                </Button>
              ) : (
                <>
                  <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t.startParty}</h2>
                  <div className="grid gap-3">
                    <label className="grid gap-1.5 text-sm font-semibold text-muted-foreground">
                      {t.eventName}
                      <Input value={event} onChange={(e) => setEvent(e.target.value)} placeholder={t.eventPlaceholder} maxLength={50} />
                    </label>
                    <label className="grid gap-1.5 text-sm font-semibold text-muted-foreground">
                      {t.budget}
                      <BudgetField t={t} amount={amount} setAmount={setAmount} currency={currency} setCurrency={setCurrency} currencies={currencies} />
                    </label>
                    <DateField t={t} value={when} onChange={setWhen} />
                    <label className="flex items-start gap-2.5 rounded-xl border border-input px-3 py-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={separateGroups}
                        onChange={(e) => setSeparateGroups(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                      />
                      <span>
                        <b className="block">{t.separateGroups}</b>
                        <span className="text-muted-foreground">{separateGroups ? t.separateGroupsOn : t.separateGroupsOff}</span>
                      </span>
                    </label>
                  </div>
                  <InviteButton t={t} event={event} budget={budget} date={date} separateGroups={separateGroups} primary />
                  <Button variant="link" className="mx-auto" onClick={() => setShowCreate(false)}>
                    ← {t.back}
                  </Button>
                </>
              )}
              <Button
                variant="link"
                className="mx-auto"
                onClick={() => {
                  if (!showLocal) {
                    // Switching to quick draw: close and clear the half-filled party form.
                    setShowCreate(false);
                    setEvent("");
                    setAmount("");
                  }
                  setShowLocal((v) => !v);
                }}
              >
                {showLocal ? `← ${t.back}` : t.quickDrawToggle}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {cloudEnabled && !showLocal && <HowItWorks t={t} />}

      {showLocal && (
        <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
          <CardHeader>
            <CardTitle className="text-xl">{t.localDrawTitle}</CardTitle>
            <CardDescription>{t.localDrawSub}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t.addName}
                aria-label={t.addName}
                enterKeyHint="done"
                autoCapitalize="words"
                maxLength={40}
                className="flex-1"
              />
              <Button type="submit" variant="secondary" disabled={!input.trim()}>
                {t.add}
              </Button>
            </form>

            {names.length > 0 && (
              <>
                <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {t.people(names.length)}
                </div>
                <ul className="flex flex-wrap gap-2">
                  {names.map((n) => (
                    <li key={n}>
                      <Badge variant="secondary" className="py-1.5 pl-1 pr-1.5">
                        <span className="pl-2">{n}</span>
                        <button
                          aria-label={`${t.remove} ${n}`}
                          className="grid h-6 w-6 place-items-center rounded-full text-base leading-none text-secondary transition hover:bg-secondary/20"
                          onClick={() => setNames(names.filter((x) => x !== n))}
                        >
                          ×
                        </button>
                      </Badge>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {!cloudEnabled && (
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-sm font-semibold text-muted-foreground">
                  {t.eventName}
                  <Input value={event} onChange={(e) => setEvent(e.target.value)} placeholder={t.eventPlaceholder} maxLength={50} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-muted-foreground">
                  {t.budget}
                  <BudgetField t={t} amount={amount} setAmount={setAmount} currency={currency} setCurrency={setCurrency} currencies={currencies} />
                </label>
                <DateField t={t} value={when} onChange={setWhen} />
              </div>
            )}

            {names.length < 3 && <p className="text-sm font-semibold text-destructive">{t.minPeople}</p>}
            <Button size="lg" disabled={names.length < 3} onClick={doDraw}>
              {t.draw}
            </Button>
            {!cloudEnabled && <InviteButton t={t} event={event} budget={budget} date={date} />}
            {names.length > 0 && (
              <Button variant="ghost" onClick={() => setNames([])}>
                {t.clear}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function HowItWorks({ t }: { t: Dict }) {
  // Open by default for first-time visitors (no saved parties yet).
  const firstVisit = useMemo(() => listMyParties().length === 0, []);
  return (
    <Card className="animate-in fade-in slide-in-from-bottom-4 duration-300">
      <CardContent>
        <details open={firstVisit} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-extrabold">
            {t.howTitle}
            <span className="text-muted-foreground transition-transform group-open:rotate-180">▾</span>
          </summary>
          <ol className="mt-4 grid gap-4">
            {t.howSteps.map(([icon, title, body], i) => (
              <li key={i} className="flex gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-xl">{icon}</span>
                <span>
                  <b className="block">
                    {i + 1}. {title}
                  </b>
                  <small className="block text-sm text-muted-foreground">{body}</small>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">📱 {t.howLocal}</p>
        </details>
      </CardContent>
    </Card>
  );
}

function BudgetField({
  t,
  amount,
  setAmount,
  currency,
  setCurrency,
  currencies,
}: {
  t: Dict;
  amount: string;
  setAmount: (v: string) => void;
  currency: string;
  setCurrency: (v: string) => void;
  currencies: string[];
}) {
  return (
    <div className="flex gap-2">
      <Input
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
        placeholder={t.budgetPlaceholder}
        inputMode="numeric"
        maxLength={9}
        className="flex-1"
      />
      {currencies.length > 1 ? (
        <div role="radiogroup" aria-label={t.currency} className="flex shrink-0 rounded-xl border border-input p-1">
          {currencies.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={currency === c}
              aria-label={c}
              title={c}
              onClick={() => setCurrency(c)}
              className={cn(
                "rounded-lg px-3 text-sm font-bold transition",
                currency === c ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              )}
            >
              {currencySymbol(c)}
            </button>
          ))}
        </div>
      ) : (
        <span
          title={currency}
          className="grid shrink-0 place-items-center rounded-xl border border-input px-3 text-sm font-bold text-muted-foreground"
        >
          {currencySymbol(currency)}
        </span>
      )}
    </div>
  );
}

/** Native date+time picker: the browser shows it in the device's own date/time format. */
function DateField({ t, value, onChange }: { t: Dict; value: string; onChange: (v: string) => void }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-muted-foreground">
      {t.partyDate}
      <Input
        type="datetime-local"
        value={value}
        min={nowLocalInput()}
        onChange={(e) => onChange(e.target.value)}
        className="text-foreground"
      />
    </label>
  );
}

function ChoiceButton({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-2xl border-2 border-border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-muted active:scale-[.98]"
    >
      <span className="text-3xl">{icon}</span>
      <span>
        <b className="block text-lg">{title}</b>
        <small className="block text-sm text-muted-foreground">{subtitle}</small>
      </span>
    </button>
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
      <Card className="animate-in fade-in zoom-in-95 duration-300">
        <CardContent className="items-center py-10 text-center">
          <div className="text-6xl">🎉</div>
          <h1 className="text-2xl font-extrabold">{t.done}</h1>
          <p className="text-muted-foreground">{t.doneSub}</p>
          <Button className="w-full" onClick={onDone}>{t.back}</Button>
        </CardContent>
      </Card>
    );

  const name = names[i];
  const next = names[i + 1];

  return (
    <Card>
      <CardContent className="items-center py-8 text-center">
        <span className="rounded-full bg-secondary/10 px-4 py-1 text-sm font-bold text-secondary">
          {i + 1} / {names.length}
        </span>
        {!ready ? (
          <>
            <h1 className="text-2xl font-extrabold">{t.passTitle(name)}</h1>
            <p className="text-muted-foreground">{t.passHint}</p>
            <Button className="w-full" onClick={() => setReady(true)}>
              {t.imReady}
              {name}
            </Button>
          </>
        ) : !shown ? (
          <>
            <h1 className="text-2xl font-extrabold">{t.hello(name)}</h1>
            <button
              onClick={() => setShown(true)}
              aria-label={t.tapReveal}
              className="animate-wiggle text-[110px] leading-none transition-transform hover:scale-110 active:scale-95"
            >
              🎁
            </button>
            <p className="text-muted-foreground">{t.tapReveal}</p>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">{t.youGot}</p>
            <div className="animate-pop break-words text-4xl font-black text-primary">{pairs[name]}</div>
            <p className="text-muted-foreground">{t.keepSecret}</p>
            <Button
              className="w-full"
              onClick={() => {
                setShown(false);
                setReady(false);
                setI(i + 1);
              }}
            >
              {next ? t.next(next) : t.hide}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------------- Share links ---------------- */

function Links({
  t,
  names,
  pairs,
  event,
  budget,
  date,
  onBack,
}: {
  t: Dict;
  names: string[];
  pairs: Record<string, string>;
  event: string;
  budget: string;
  date: string;
  onBack: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const link = (n: string) =>
    `${location.origin}${location.pathname}#/r/${encode({
      g: n,
      r: pairs[n],
      e: event.trim() || undefined,
      b: budget.trim() || undefined,
      d: date || undefined,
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
    <Card>
      <CardHeader>
        <CardTitle>{t.modeLinks}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="rounded-xl bg-accent/15 px-3 py-2.5 text-sm font-medium text-accent-foreground">
          ⚠️ {t.shareWarn}
        </p>
        <ul className="grid gap-3">
          {names.map((n) => (
            <li key={n} className="grid gap-2.5 rounded-2xl border border-border p-3.5">
              <span className="font-bold">{t.shareFor(n)}</span>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1" onClick={() => share(n)}>
                  {t.share}
                </Button>
                <Button size="sm" variant="outline" className="flex-1" onClick={() => copy(n)}>
                  {copied === n ? t.copied : t.copy}
                </Button>
                <Button size="sm" variant="outline" className="flex-1" asChild>
                  <a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${text(n)} ${link(n)}`)}`}>
                    {t.whatsapp}
                  </a>
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Button variant="ghost" onClick={onBack}>← {t.back}</Button>
      </CardContent>
    </Card>
  );
}

function Snow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: (i * 61) % 100,
        delay: (i * 1.3) % 9,
        dur: 9 + ((i * 7) % 8),
        size: 14 + ((i * 5) % 18),
      })),
    []
  );
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      {flakes.map((f, i) => (
        <span
          key={i}
          className={cn("absolute -top-8 animate-fall text-white/85 drop-shadow")}
          style={{
            left: `${f.left}%`,
            animationDelay: `-${f.delay}s`,
            animationDuration: `${f.dur}s`,
            fontSize: f.size,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

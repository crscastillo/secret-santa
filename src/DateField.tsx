import { useMemo } from "react";
import { X } from "lucide-react";
import type { Dict } from "./i18n";
import { dateLocale, formatWhen, isPast, localDay, toIso } from "./when";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const DEFAULT_TIME = "19:00";
const pad = (n: number) => String(n).padStart(2, "0");
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Every half hour of the day, as "HH:mm". */
const SLOTS = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);

/** Upcoming one-tap dates: this Friday and Saturday, and the next Dec 24 / 25 / 31. */
function quickDays(lang: string): { day: string; label: string }[] {
  const now = new Date();
  const today = localDay(now);
  const out = new Map<string, string>();
  const fmt = new Intl.DateTimeFormat(dateLocale(lang), { weekday: "short", day: "numeric", month: "short" });
  for (const wd of [5, 6]) {
    const d = new Date(now);
    d.setDate(d.getDate() + ((wd - d.getDay() + 7) % 7));
    out.set(localDay(d), fmt.format(d));
  }
  for (const [m, day, icon] of [[11, 24, "🎄"], [11, 25, "🎁"], [11, 31, "🎆"]] as const) {
    let d = new Date(now.getFullYear(), m, day);
    if (localDay(d) < today) d = new Date(now.getFullYear() + 1, m, day);
    out.set(localDay(d), `${icon} ${fmt.format(d)}`);
  }
  return [...out.entries()]
    .filter(([day]) => day >= today)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 5)
    .map(([day, label]) => ({ day, label }));
}

/**
 * Party date & time: quick-pick chips, a date field that can't go into the past, a
 * half-hour time list (earlier slots disabled for today), and a readable preview.
 * value / onChange use a local "YYYY-MM-DDTHH:mm" string, "" when unset.
 */
export function DateField({ t, value, onChange }: { t: Dict; value: string; onChange: (v: string) => void }) {
  const [day, time] = value ? value.split("T") : ["", ""];
  const today = localDay(new Date());
  const chips = useMemo(() => quickDays(t.locale), [t.locale]);
  const timeFmt = useMemo(
    () => new Intl.DateTimeFormat(dateLocale(t.locale), { hour: "numeric", minute: "2-digit" }),
    [t.locale]
  );
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const slotPast = (d: string, s: string) => d === today && minutesOf(s) <= nowMin;

  const pickDay = (d: string) => {
    if (!d) return onChange("");
    if (d < today) d = today;
    // Keep the chosen time, or default to the evening — moved to the next free slot if
    // that's already gone today.
    let tm = time || DEFAULT_TIME;
    if (slotPast(d, tm)) tm = SLOTS.find((s) => !slotPast(d, s)) ?? "23:30";
    onChange(`${d}T${tm}`);
  };

  const past = value !== "" && isPast(value);

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between text-sm font-semibold text-muted-foreground">
        {t.partyDate}
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs hover:bg-muted"
          >
            <X className="h-3 w-3" /> {t.clearDate}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.day}
            type="button"
            onClick={() => pickDay(c.day)}
            aria-pressed={day === c.day}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-semibold transition active:scale-95",
              day === c.day
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:border-primary/50"
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          type="date"
          value={day}
          min={today}
          onChange={(e) => pickDay(e.target.value)}
          aria-label={t.partyDay}
          className={cn("[color-scheme:light]", !day && "text-muted-foreground")}
        />
        <select
          value={time}
          disabled={!day}
          onChange={(e) => onChange(`${day}T${e.target.value}`)}
          aria-label={t.partyTime}
          className="h-14 rounded-xl border-2 border-border bg-card px-3 text-base text-foreground transition-colors focus-visible:border-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          {!day && <option value="">{t.partyTime}</option>}
          {SLOTS.map((s) => (
            <option key={s} value={s} disabled={slotPast(day, s)}>
              {timeFmt.format(new Date(2000, 0, 1, minutesOf(s) / 60, minutesOf(s) % 60))}
            </option>
          ))}
        </select>
      </div>

      {value &&
        (past ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{t.datePast}</p>
        ) : (
          <p className="rounded-lg bg-secondary/10 px-3 py-2 text-sm font-semibold text-secondary">
            🗓️ {formatWhen(toIso(value), t.locale)}
          </p>
        ))}
    </div>
  );
}

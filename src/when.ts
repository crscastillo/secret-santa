// Party date & time. Picked with a native <input type="datetime-local"> (the browser
// shows it in the device's own date/time format), stored as an ISO instant, and shown
// back in each viewer's own locale and time zone.

/** "2026-12-24T19:30" (local wall time from the input) → ISO instant, or "" if empty/invalid. */
export function toIso(local: string): string {
  if (!local) return "";
  const d = new Date(local);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

/**
 * The app's language with the browser's region, so the words match the app ("jueves",
 * not "Thursday", when it's in Spanish) while the clock and day order follow the device
 * (a US phone: 7:30 p.m.; Spain: 19:30).
 */
function dateLocale(lang: string): string[] {
  const out: string[] = [];
  try {
    for (const l of navigator.languages?.length ? navigator.languages : [navigator.language]) {
      const loc = new Intl.Locale(l);
      if (loc.language === lang) out.push(l);
    }
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (region) out.push(`${lang}-${region}`);
  } catch {}
  out.push(lang);
  return out;
}

/** ISO instant → "Thursday, December 24 at 7:30 PM" / "jueves, 24 de diciembre, 7:30 p.m."
 * (year added only when the party isn't within the coming months). */
export function formatWhen(iso: string | null | undefined, lang = "en"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const monthsAway = (d.getTime() - Date.now()) / (30 * 864e5);
  const showYear = monthsAway < -1 || monthsAway > 10;
  try {
    return new Intl.DateTimeFormat(dateLocale(lang), {
      weekday: "long",
      day: "numeric",
      month: "long",
      ...(showYear ? { year: "numeric" } : {}),
      hour: "numeric",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

/** Now, as the "YYYY-MM-DDTHH:mm" value a datetime-local input expects (used as its min). */
export function nowLocalInput(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

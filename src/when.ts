// Party date & time. Picked with a native <input type="datetime-local"> (the browser
// shows it in the device's own date/time format), stored as an ISO instant, and shown
// back in each viewer's own locale and time zone.

/** "2026-12-24T19:30" (local wall time from the input) → ISO instant, or "" if empty/invalid. */
export function toIso(local: string): string {
  if (!local) return "";
  const d = new Date(local);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

/** ISO instant → "Thursday, December 24, 2026 at 7:30 PM" in the browser's own locale. */
export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(d);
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

export interface Payload {
  g: string; // giver
  r: string; // receiver
  e?: string; // event
  b?: string; // budget
  d?: string; // party date, ISO instant
}

/** Shuffle then chain each person to the next: one big loop, nobody draws themselves. */
export function draw(names: string[]): Record<string, string> {
  const a = [...names];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  const out: Record<string, string> = {};
  a.forEach((n, i) => (out[n] = a[(i + 1) % a.length]));
  return out;
}

export function encode(p: Payload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(p));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decode(s: string): Payload | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const p = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof p.g === "string" && typeof p.r === "string") return p;
  } catch {}
  return null;
}

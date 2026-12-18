// System notifications for "the organizer started the picking", shown by the page itself
// while it's open (it already polls for the start) — no Web Push server involved.

export const notifySupported = typeof window !== "undefined" && "Notification" in window;

export function notifyPermission(): NotificationPermission | "unsupported" {
  return notifySupported ? Notification.permission : "unsupported";
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

/** Ask for permission (must be called from a tap). Also readies the service worker. */
export async function enableNotify(): Promise<NotificationPermission | "unsupported"> {
  if (!notifySupported) return "unsupported";
  const p = await Notification.requestPermission();
  if (p === "granted") await registration();
  return p;
}

export async function showNotification(title: string, body: string, tag: string): Promise<void> {
  if (notifyPermission() !== "granted") return;
  const options: NotificationOptions = { body, tag, data: { url: location.href } };
  const reg = await registration();
  if (reg) {
    try {
      await reg.showNotification(title, options);
      return;
    } catch {}
  }
  // Desktop browsers without a service worker: the plain constructor still works there.
  try {
    new Notification(title, options);
  } catch {}
}

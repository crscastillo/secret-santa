export type Lang = "en" | "es";

export const dict = {
  en: {
    title: "Secret Santa",
    tagline: "Draw names in under a minute. No sign-up.",
    eventName: "Event name (optional)",
    eventPlaceholder: "Office party 2026",
    budget: "Budget (optional)",
    budgetPlaceholder: "$20",
    addName: "Add a name",
    add: "Add",
    people: (n: number) => `${n} ${n === 1 ? "person" : "people"}`,
    minPeople: "Add at least 3 people to draw.",
    remove: "Remove",
    draw: "Draw names 🎁",
    clear: "Start over",
    resultTitle: "Names drawn!",
    resultSub: "Pick how everyone finds out who they got.",
    modePhone: "Pass the phone",
    modePhoneSub: "Everyone checks in turn on this device",
    modeLinks: "Send private links",
    modeLinksSub: "Each person gets their own secret link",
    redraw: "Draw again",
    back: "Back",
    passTitle: (n: string) => `Pass the phone to ${n}`,
    passHint: "Only look if you're this person!",
    imReady: "I'm " ,
    tapReveal: "Tap to reveal",
    youGot: "You're the Secret Santa for",
    hide: "Got it, hide",
    next: (n: string) => `Next: ${n}`,
    done: "All done 🎉",
    doneSub: "Everyone knows who they got. Have fun!",
    shareFor: (n: string) => `Link for ${n}`,
    share: "Share",
    copy: "Copy",
    copied: "Copied ✓",
    whatsapp: "WhatsApp",
    shareWarn: "Send each link only to its person — anyone with the link can see the name inside.",
    shareText: (n: string, e: string) =>
      `🎅 ${e ? e + ": " : ""}${n}, find out who you're the Secret Santa for:`,
    hello: (n: string) => `Hi ${n}!`,
    revealIntro: "You were drawn as a Secret Santa. Tap the gift to see who you got.",
    keepSecret: "Keep it secret! 🤫",
    budgetLine: (b: string) => `Suggested budget: ${b}`,
    makeOwn: "Organize your own Secret Santa",
    badLink: "This link doesn't look right.",
    badLinkSub: "Ask the organizer to send it again.",
    home: "Home",
    lang: "Español",
  },
  es: {
    title: "Amigo Secreto",
    tagline: "Sortea en menos de un minuto. Sin registro.",
    eventName: "Nombre del evento (opcional)",
    eventPlaceholder: "Fiesta de la oficina 2026",
    budget: "Presupuesto (opcional)",
    budgetPlaceholder: "$20",
    addName: "Añade un nombre",
    add: "Añadir",
    people: (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`,
    minPeople: "Añade al menos 3 personas para sortear.",
    remove: "Quitar",
    draw: "Sortear 🎁",
    clear: "Empezar de nuevo",
    resultTitle: "¡Sorteo hecho!",
    resultSub: "Elige cómo se enterará cada quien de su amigo secreto.",
    modePhone: "Pasar el móvil",
    modePhoneSub: "Cada persona mira por turnos en este dispositivo",
    modeLinks: "Enviar enlaces privados",
    modeLinksSub: "Cada persona recibe su propio enlace secreto",
    redraw: "Sortear otra vez",
    back: "Atrás",
    passTitle: (n: string) => `Pasa el móvil a ${n}`,
    passHint: "¡Solo mira si eres esta persona!",
    imReady: "Soy ",
    tapReveal: "Toca para revelar",
    youGot: "Eres el amigo secreto de",
    hide: "Entendido, ocultar",
    next: (n: string) => `Siguiente: ${n}`,
    done: "¡Todo listo! 🎉",
    doneSub: "Todos saben a quién les tocó. ¡A divertirse!",
    shareFor: (n: string) => `Enlace para ${n}`,
    share: "Compartir",
    copy: "Copiar",
    copied: "Copiado ✓",
    whatsapp: "WhatsApp",
    shareWarn: "Envía cada enlace solo a su persona: quien tenga el enlace puede ver el nombre.",
    shareText: (n: string, e: string) =>
      `🎅 ${e ? e + ": " : ""}${n}, descubre de quién eres el amigo secreto:`,
    hello: (n: string) => `¡Hola ${n}!`,
    revealIntro: "Te tocó participar en un amigo secreto. Toca el regalo para ver a quién te tocó.",
    keepSecret: "¡Guárdalo en secreto! 🤫",
    budgetLine: (b: string) => `Presupuesto sugerido: ${b}`,
    makeOwn: "Organiza tu propio amigo secreto",
    badLink: "Este enlace no parece correcto.",
    badLinkSub: "Pide al organizador que lo envíe de nuevo.",
    home: "Inicio",
    lang: "English",
  },
} as const;

export type Dict = (typeof dict)["en"];

const KEY = "ss-lang";

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch {}
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === "es") return "es";
    if (p === "en") return "en";
  }
  return "en";
}

export function saveLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  document.documentElement.lang = l;
}

// Picks a "local" currency for the budget field from where the device is,
// and formats a budget amount as text (the budget is stored as plain text).

// Time zone → currency. The time zone follows the device's location, which is
// a better guess than the UI language (a phone in Costa Rica set to English).
const TZ_CURRENCY: Record<string, string> = {
  "America/Mexico_City": "MXN", "America/Cancun": "MXN", "America/Merida": "MXN", "America/Monterrey": "MXN",
  "America/Matamoros": "MXN", "America/Chihuahua": "MXN", "America/Ciudad_Juarez": "MXN", "America/Ojinaga": "MXN",
  "America/Mazatlan": "MXN", "America/Bahia_Banderas": "MXN", "America/Hermosillo": "MXN", "America/Tijuana": "MXN",
  "America/Guatemala": "GTQ", "America/Belize": "BZD", "America/El_Salvador": "USD", "America/Tegucigalpa": "HNL",
  "America/Managua": "NIO", "America/Costa_Rica": "CRC", "America/Panama": "USD",
  "America/Havana": "CUP", "America/Santo_Domingo": "DOP", "America/Port-au-Prince": "HTG", "America/Jamaica": "JMD",
  "America/Puerto_Rico": "USD", "America/Port_of_Spain": "TTD",
  "America/Bogota": "COP", "America/Caracas": "VES", "America/Guayaquil": "USD", "Pacific/Galapagos": "USD",
  "America/Lima": "PEN", "America/La_Paz": "BOB", "America/Santiago": "CLP", "America/Punta_Arenas": "CLP",
  "Pacific/Easter": "CLP", "America/Asuncion": "PYG", "America/Montevideo": "UYU",
  "America/Buenos_Aires": "ARS", "America/Argentina/Buenos_Aires": "ARS", "America/Argentina/Cordoba": "ARS",
  "America/Argentina/Mendoza": "ARS", "America/Argentina/Salta": "ARS", "America/Argentina/Ushuaia": "ARS",
  "America/Sao_Paulo": "BRL", "America/Bahia": "BRL", "America/Fortaleza": "BRL", "America/Recife": "BRL",
  "America/Manaus": "BRL", "America/Belem": "BRL", "America/Cuiaba": "BRL", "America/Porto_Velho": "BRL",
  "America/Toronto": "CAD", "America/Vancouver": "CAD", "America/Edmonton": "CAD", "America/Winnipeg": "CAD",
  "America/Halifax": "CAD", "America/St_Johns": "CAD", "America/Regina": "CAD",
  "Europe/London": "GBP", "Europe/Dublin": "EUR", "Europe/Madrid": "EUR", "Atlantic/Canary": "EUR",
  "Europe/Lisbon": "EUR", "Europe/Paris": "EUR", "Europe/Berlin": "EUR", "Europe/Rome": "EUR",
  "Europe/Amsterdam": "EUR", "Europe/Brussels": "EUR", "Europe/Vienna": "EUR", "Europe/Athens": "EUR",
  "Europe/Helsinki": "EUR", "Europe/Zurich": "CHF", "Europe/Stockholm": "SEK", "Europe/Oslo": "NOK",
  "Europe/Copenhagen": "DKK", "Europe/Warsaw": "PLN", "Europe/Prague": "CZK", "Europe/Budapest": "HUF",
  "Europe/Bucharest": "RON", "Europe/Istanbul": "TRY",
  "Asia/Tokyo": "JPY", "Asia/Seoul": "KRW", "Asia/Shanghai": "CNY", "Asia/Hong_Kong": "HKD",
  "Asia/Singapore": "SGD", "Asia/Manila": "PHP", "Asia/Kolkata": "INR", "Asia/Calcutta": "INR",
  "Asia/Jakarta": "IDR", "Asia/Bangkok": "THB", "Asia/Dubai": "AED", "Asia/Jerusalem": "ILS",
  "Australia/Sydney": "AUD", "Australia/Melbourne": "AUD", "Australia/Brisbane": "AUD", "Australia/Perth": "AUD",
  "Pacific/Auckland": "NZD", "Africa/Johannesburg": "ZAR", "Africa/Lagos": "NGN", "Africa/Cairo": "EGP",
};

// Country → currency, for when the time zone isn't in the table above.
const REGION_CURRENCY: Record<string, string> = {
  US: "USD", MX: "MXN", GT: "GTQ", BZ: "BZD", SV: "USD", HN: "HNL", NI: "NIO", CR: "CRC", PA: "USD",
  CU: "CUP", DO: "DOP", PR: "USD", CO: "COP", VE: "VES", EC: "USD", PE: "PEN", BO: "BOB", CL: "CLP",
  PY: "PYG", UY: "UYU", AR: "ARS", BR: "BRL", CA: "CAD", GB: "GBP", IE: "EUR", ES: "EUR", PT: "EUR",
  FR: "EUR", DE: "EUR", IT: "EUR", NL: "EUR", BE: "EUR", AT: "EUR", GR: "EUR", FI: "EUR", CH: "CHF",
  SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", TR: "TRY", JP: "JPY",
  KR: "KRW", CN: "CNY", HK: "HKD", SG: "SGD", PH: "PHP", IN: "INR", ID: "IDR", TH: "THB", AE: "AED",
  IL: "ILS", AU: "AUD", NZ: "NZD", ZA: "ZAR", NG: "NGN", EG: "EGP",
};

export function localCurrency(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_CURRENCY[tz]) return TZ_CURRENCY[tz];
  } catch {}
  try {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      const region = new Intl.Locale(l).region;
      if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
    }
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  } catch {}
  return "USD";
}

/** Currencies to offer: USD first, then the local one if it differs. */
export function currencyOptions(): string[] {
  const local = localCurrency();
  return local === "USD" ? ["USD"] : ["USD", local];
}

/**
 * Short symbol for a currency: "₡" for CRC, "€" for EUR, "$" for USD. Other dollars and
 * pesos also narrow to "$", so those get their prefixed form instead ("MX$", "CA$") to
 * never be mistaken for US dollars.
 */
export function currencySymbol(currency: string): string {
  try {
    const part = (display: "narrowSymbol" | "symbol") =>
      new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: display })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency;
    const narrow = part("narrowSymbol");
    return narrow === "$" && currency !== "USD" ? part("symbol") : narrow;
  } catch {
    return currency;
  }
}

/** "25000" + "CRC" → "₡25,000"; "20" + "USD" → "$20"; "300" + "MXN" → "MX$300". */
export function formatBudget(amount: string, currency: string): string {
  const n = Number(amount.replace(/,/g, ""));
  if (!amount.trim() || !isFinite(n) || n <= 0) return "";
  try {
    const num = new Intl.NumberFormat("en", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
    return `${currencySymbol(currency)}${num}`;
  } catch {
    return `${n} ${currency}`;
  }
}

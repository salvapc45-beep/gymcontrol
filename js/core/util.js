// =====================================================================
// Utilidades: fechas en America/Caracas, dinero, validaciones, DOM
// =====================================================================

export const TZ = "America/Caracas";
const DAY = 86400000;

/** Fecha de hoy en Caracas como "YYYY-MM-DD" */
export function today() {
  return isoDateInTZ(new Date());
}

/** Convierte un Date a "YYYY-MM-DD" según la hora de Caracas */
export function isoDateInTZ(d) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

/** Hora actual en Caracas "HH:MM" */
export function nowHHMM() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

/** Suma días a una fecha "YYYY-MM-DD" (sin problemas de zona horaria) */
export function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + n * DAY;
  return new Date(t).toISOString().slice(0, 10);
}

/** Días entre dos fechas ISO (b - a) */
export function daysBetween(a, b) {
  const pa = a.split("-").map(Number), pb = b.split("-").map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / DAY);
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "2026-12-06" → "6 dic 2026" */
export function fmtDate(iso, { year = true } = {}) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MESES[m - 1]}${year ? " " + y : ""}`;
}

/** "Domingo 6 de diciembre" */
export function fmtLongToday() {
  const s = new Intl.DateTimeFormat("es-VE", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Fecha y hora legible en Caracas desde milisegundos */
export function fmtDateTime(ms) {
  if (!ms) return "—";
  return new Intl.DateTimeFormat("es-VE", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms)).replace(/\s?a\.\s?m\./, " a. m.").replace(/\s?p\.\s?m\./, " p. m.");
}
export function fmtTime(ms) {
  return new Intl.DateTimeFormat("es-VE", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms));
}

/** Tiempo relativo corto: "hace 5 min" */
export function ago(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "hace un momento";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

export function dayName(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// ---------- Dinero ----------
const usdFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bsFmt = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const usd = (n) => `$${usdFmt.format(Number(n) || 0)}`;
export const usd0 = (n) => `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0))}`;
export const bs = (n) => `Bs ${bsFmt.format(Number(n) || 0)}`;
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Lee un número escrito como "1.234,56" o "1234.56" */
export function parseAmount(v) {
  if (typeof v === "number") return v;
  let s = String(v || "").trim().replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > ld) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  return Number(s);
}

// ---------- Validaciones (Venezuela) ----------
/** Cédula: V-12345678 / E-1234567 / solo dígitos */
export function normCedula(v) {
  const s = String(v || "").toUpperCase().replace(/[\s.\-]/g, "");
  const m = s.match(/^([VEJP])?(\d{5,9})$/);
  if (!m) return null;
  return `${m[1] || "V"}-${m[2]}`;
}
export function cedulaDigits(v) { return String(v || "").replace(/\D/g, ""); }

/** Teléfono venezolano móvil o fijo: 0412-1234567, +58 414..., 4141234567 */
export function normTelefono(v) {
  let s = String(v || "").replace(/[^\d+]/g, "");
  if (s.startsWith("+58")) s = "0" + s.slice(3);
  else if (s.startsWith("58") && s.length === 12) s = "0" + s.slice(2);
  else if (s.length === 10 && !s.startsWith("0")) s = "0" + s;
  if (!/^0(41[246]|42[246]|2\d{2})\d{7}$/.test(s)) return null;
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
/** Para wa.me: 584141234567 */
export function waNumber(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.startsWith("58")) return d;
  if (d.startsWith("0")) return "58" + d.slice(1);
  return d;
}
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());

// ---------- Texto ----------
export function initials(name) {
  return String(name || "?").replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
}
export function norm(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/** Plantilla de mensajes con variables {nombre}, {gym}, {fecha}, {monto}, {link} */
export function fillTemplate(tpl, vars) {
  return String(tpl || "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

/** Token aleatorio criptográficamente seguro (para QR e invitaciones) */
export function randomToken(bytes = 18) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- DOM ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Crea elementos desde un string HTML */
export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function luminance(hex) {
  const c = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Carga un script local solo cuando se necesita (librerías pesadas) */
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("No se pudo cargar " + src));
      document.head.appendChild(s);
    });
  }
  return loaded[src];
}

export function copyText(t) {
  return navigator.clipboard?.writeText(t).catch(() => {
    const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
  });
}

// =====================================================================
// Reglas del negocio: estados de membresía, renovación, veredicto de
// check-in y catálogos (tipos de plan, métodos de pago, roles).
// =====================================================================
import { today, addDays, daysBetween, nowHHMM, round2 } from "./util.js";

export const ROLES = {
  superadmin: "Superadmin",
  owner: "Dueño",
  reception: "Recepción",
  trainer: "Entrenador",
  member: "Socio",
};

export const PLAN_TYPES = {
  mensual: { label: "Mensual", dias: 30 },
  quincenal: { label: "Quincenal", dias: 15 },
  semanal: { label: "Semanal", dias: 7 },
  diario: { label: "Diario", dias: 1 },
  trimestral: { label: "Trimestral", dias: 90 },
  semestral: { label: "Semestral", dias: 180 },
  anual: { label: "Anual", dias: 365 },
  paquete_clases: { label: "Paquete de clases", dias: 30 },
  familiar: { label: "Familiar", dias: 30 },
};

export const METHODS = {
  pago_movil: { label: "Pago móvil", icon: "smartphone", bs: true },
  transferencia: { label: "Transferencia", icon: "landmark", bs: true },
  punto: { label: "Punto de venta", icon: "credit-card", bs: true },
  efectivo_bs: { label: "Efectivo Bs", icon: "banknote", bs: true },
  efectivo_usd: { label: "Efectivo $", icon: "dollar-sign", bs: false },
  zelle: { label: "Zelle", icon: "send", bs: false },
  binance: { label: "Binance", icon: "bitcoin", bs: false },
};

/** Métodos que el socio puede reportar desde el portal */
export const REPORTABLE = ["pago_movil", "transferencia", "zelle", "binance"];

export const STATES = {
  activo: { label: "Activo", tone: "ok", icon: "circle-check" },
  por_vencer: { label: "Por vencer", tone: "warn", icon: "clock-alert" },
  vencido: { label: "Vencido", tone: "bad", icon: "circle-x" },
  congelado: { label: "Congelado", tone: "info", icon: "snowflake" },
  inactivo: { label: "Inactivo", tone: "", icon: "circle-minus" },
  pendiente: { label: "Por aprobar", tone: "accent", icon: "hourglass" },
};

export const PAY_STATES = {
  pendiente: { label: "Por aprobar", tone: "warn", icon: "hourglass" },
  aprobado: { label: "Aprobado", tone: "ok", icon: "circle-check" },
  rechazado: { label: "Rechazado", tone: "bad", icon: "circle-x" },
  anulado: { label: "Anulado", tone: "", icon: "ban" },
};

/** Días antes del vencimiento en que el socio pasa a "por vencer" */
export const DIAS_POR_VENCER = 3;
/** Días vencido después de los cuales se considera inactivo */
export const DIAS_INACTIVO = 60;

/**
 * Calcula el estado de un socio a partir de su fecha de vencimiento.
 * Se usa siempre en pantalla para que nunca muestre un estado viejo.
 */
export function computeState(m, hoy = today()) {
  if (!m) return "inactivo";
  if (m.estado === "pendiente") return "pendiente";
  if (m.estado === "congelado") return "congelado";
  if (m.estado === "inactivo" && m.inactivoManual) return "inactivo";
  if (!m.fechaVence) return "inactivo";
  const d = daysBetween(hoy, m.fechaVence);
  if (d < -DIAS_INACTIVO) return "inactivo";
  if (d < 0) return "vencido";
  if (d <= DIAS_POR_VENCER) return "por_vencer";
  return "activo";
}

/** Días que faltan para vencer (negativo = días vencido) */
export function daysLeft(m, hoy = today()) {
  if (!m?.fechaVence) return null;
  return daysBetween(hoy, m.fechaVence);
}

/**
 * Nueva fecha de vencimiento al renovar.
 * Si aún estaba activo, se suma desde la fecha de vencimiento;
 * si ya estaba vencido, se suma desde hoy.
 */
export function renewalDates(member, plan, hoy = today()) {
  const dias = Number(plan?.duracionDias) || PLAN_TYPES[plan?.tipo]?.dias || 30;
  const activo = member?.fechaVence && member.fechaVence >= hoy;
  const desde = activo ? member.fechaVence : hoy;
  return { desde, hasta: addDays(desde, dias), dias, continua: !!activo };
}

/** Deuda generada al renovar con un monto menor al precio del plan */
export function debtFrom(plan, montoUSD) {
  return round2(Math.max(0, (Number(plan?.precioUSD) || 0) - (Number(montoUSD) || 0)));
}

/** ¿La hora actual está dentro del horario permitido del plan? */
export function inSchedule(plan, hhmm = nowHHMM()) {
  const h = plan?.horarioPermitido;
  if (!h || !h.desde || !h.hasta) return true;
  return h.desde <= h.hasta ? hhmm >= h.desde && hhmm <= h.hasta : hhmm >= h.desde || hhmm <= h.hasta;
}

/**
 * Veredicto en la puerta.
 * verde = al día · amarillo = entra con aviso (por vencer o con deuda)
 * rojo = no entra (vencido, congelado, inactivo, fuera de horario)
 */
export function checkinVerdict(member, plan, gym) {
  const st = computeState(member);
  const d = daysLeft(member);
  if (gym?.estadoSuscripcion === "suspendido") return { tone: "bad", allowed: false, motivo: "El sistema del gimnasio está suspendido" };
  if (st === "pendiente") return { tone: "bad", allowed: false, motivo: "Registro pendiente de aprobación" };
  if (st === "congelado") return { tone: "bad", allowed: false, motivo: "Membresía congelada" };
  if (st === "inactivo") return { tone: "bad", allowed: false, motivo: member.fechaVence ? `Inactivo desde ${member.fechaVence}` : "Sin plan activo" };
  if (st === "vencido") return { tone: "bad", allowed: false, motivo: d === -1 ? "Venció ayer" : `Vencido hace ${-d} días` };
  if (!inSchedule(plan)) return { tone: "bad", allowed: false, motivo: `Fuera de horario (${plan.horarioPermitido.desde}–${plan.horarioPermitido.hasta})` };
  const deuda = Number(member.deudaUSD) || 0;
  if (st === "por_vencer" || deuda > 0) {
    const parts = [];
    if (st === "por_vencer") parts.push(d === 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : `Vence en ${d} días`);
    if (deuda > 0) parts.push(`Debe $${deuda.toFixed(2)}`);
    return { tone: "warn", allowed: true, motivo: parts.join(" · ") };
  }
  return { tone: "ok", allowed: true, motivo: `Al día · vence en ${d} días` };
}

/** Contenido del QR del socio. No lleva la cédula: lleva un token aleatorio. */
export const qrPayload = (gymId, memberId, token) => `GC1|${gymId}|${memberId}|${token}`;
export function parseQr(text) {
  const p = String(text || "").trim().split("|");
  if (p.length !== 4 || p[0] !== "GC1") return null;
  return { gymId: p[1], memberId: p[2], token: p[3] };
}

/** Textos por defecto de las alertas (editables por cada gimnasio) */
export const DEFAULT_ALERT_TEXTS = {
  bienvenida: "¡Hola {nombre}! Bienvenido(a) a {gym}. Tu plan está activo hasta el {fecha}. Aquí tienes tu portal: {link}",
  faltan3: "Hola {nombre}, tu membresía en {gym} vence el {fecha}. Renueva a tiempo y sigue entrenando 💪 {link}",
  venceHoy: "Hola {nombre}, tu membresía en {gym} vence hoy. Puedes reportar tu pago aquí: {link}",
  vencido3: "Hola {nombre}, tu membresía en {gym} venció el {fecha}. ¡Te esperamos de vuelta! {link}",
  pagoAprobado: "¡Listo {nombre}! Recibimos tu pago de {monto}. Tu plan en {gym} vence el {fecha}.",
  pagoRechazado: "Hola {nombre}, no pudimos validar tu pago de {monto} en {gym}. Revisa el motivo en tu portal: {link}",
  inactivo10: "Hola {nombre}, te extrañamos en {gym}. ¡Vuelve a entrenar esta semana!",
  vencido30: "Hola {nombre}, hace un mes que no te vemos en {gym}. Tenemos tu plan listo cuando quieras volver: {link}",
  cumpleanos: "¡Feliz cumpleaños, {nombre}! Todo el equipo de {gym} te desea un gran día 🎉",
};

export const DEFAULT_RULES = `1. Uso obligatorio de toalla en las máquinas.
2. Regresa los discos y mancuernas a su lugar.
3. El acceso es personal con tu código QR; no se presta.
4. Los pagos se realizan por adelantado. El plan vence en la fecha indicada en tu portal.
5. El gimnasio no se hace responsable por objetos olvidados.
6. Respeta los horarios de tu plan y al personal.`;

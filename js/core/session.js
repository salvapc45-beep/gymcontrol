// =====================================================================
// Sesión: usuario actual, rol, gimnasio, colores del gimnasio,
// auditoría y tasa BCV.
// =====================================================================
import { db } from "./backend.js";
import { today, luminance, round2 } from "./util.js";

export const session = {
  user: null,       // { uid, email }
  role: null,       // superadmin | owner | reception | trainer | member
  gymId: null,
  gym: null,
  staff: null,      // documento staff del usuario (si es personal)
  memberId: null,   // si es socio
  nombre: "",
};

export const can = {
  seeMoney: () => ["owner", "superadmin"].includes(session.role),
  editPlans: () => ["owner", "superadmin"].includes(session.role),
  annulPayments: () => ["owner", "superadmin"].includes(session.role),
  deleteMembers: () => ["owner", "superadmin"].includes(session.role),
  manageStaff: () => ["owner", "superadmin"].includes(session.role),
  editGym: () => ["owner", "superadmin"].includes(session.role),
  charge: () => ["owner", "reception", "superadmin"].includes(session.role),
  checkin: () => ["owner", "reception", "superadmin"].includes(session.role),
  members: () => ["owner", "reception", "superadmin", "trainer"].includes(session.role),
  editMembers: () => ["owner", "reception", "superadmin"].includes(session.role),
};

export const gp = (sub = "") => `gyms/${session.gymId}${sub ? "/" + sub : ""}`;

/** Carga el perfil del usuario autenticado y su gimnasio */
export async function loadProfile(user) {
  Object.assign(session, { user, role: null, gymId: null, gym: null, staff: null, memberId: null, nombre: "" });
  if (!user) return session;

  const sa = await db.get(`superadmins/${user.uid}`).catch(() => null);
  if (sa) {
    session.role = "superadmin";
    session.nombre = sa.nombre || "Superadmin";
    // El superadmin puede "entrar" a un gimnasio desde su panel
    const viewing = sessionStorage.getItem("gc_sa_gym");
    if (viewing) await enterGym(viewing);
    return session;
  }

  const idx = await db.get(`userIndex/${user.uid}`);
  if (!idx) return session; // sin perfil: registro pendiente o cuenta huérfana
  session.gymId = idx.gymId;
  session.role = idx.role;
  session.memberId = idx.memberId || null;
  session.nombre = idx.nombre || user.email;

  if (idx.role !== "member") {
    session.staff = await db.get(`gyms/${idx.gymId}/staff/${user.uid}`);
    if (!session.staff || session.staff.activo === false) { session.role = null; session.blocked = "Tu usuario fue desactivado. Habla con el dueño del gimnasio."; }
  }
  session.gym = await db.get(`gyms/${idx.gymId}`);
  applyTheme(session.gym);
  // Registrar último uso del gimnasio (para el panel del superadmin)
  if (session.role && session.role !== "member" && session.gym?.ultimoUso !== today()) {
    db.update(`gyms/${idx.gymId}`, { ultimoUso: today() }).catch(() => {});
  }
  return session;
}

/** El superadmin entra a ver un gimnasio como si fuera el dueño */
export async function enterGym(gymId) {
  session.gymId = gymId;
  session.gym = await db.get(`gyms/${gymId}`);
  if (!session.gym) { sessionStorage.removeItem("gc_sa_gym"); session.gymId = null; return; }
  sessionStorage.setItem("gc_sa_gym", gymId);
  applyTheme(session.gym);
}
export function leaveGym() {
  sessionStorage.removeItem("gc_sa_gym");
  session.gymId = null; session.gym = null;
  applyTheme(null);
}

/** La interfaz toma el color de acento del gimnasio */
export function applyTheme(gym) {
  const accent = gym?.colores?.acento || "#ff6b2c";
  const root = document.documentElement.style;
  root.setProperty("--accent", accent);
  root.setProperty("--accent-ink", luminance(accent) > 0.36 ? "#111111" : "#ffffff");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#0f1012");
}

/**
 * Operación de auditoría para incluir en un batch.
 * Cada acción sensible deja: usuario, antes, después y fecha.
 */
export function auditOp(accion, { entidad, entidadId, antes = null, despues = null, nota = "" }) {
  return {
    op: "set",
    path: `${gp("auditLog")}/${db.newId(gp("auditLog"))}`,
    data: {
      accion, entidad, entidadId, antes, despues, nota,
      usuarioUid: session.user?.uid || null,
      usuarioNombre: session.nombre || session.user?.email || "",
      rol: session.role,
      ts: Date.now(),
      fecha: today(),
    },
  };
}

// ---------- Tasa BCV ----------
let rateCache = null;
/**
 * Tasa del día: primero la que registró el gimnasio hoy, luego la global
 * (exchangeRates, que llenará la función programada en Fase 2),
 * y si no hay, la última conocida.
 */
export async function getRate(force = false) {
  if (rateCache && !force && rateCache.fecha === today()) return rateCache;
  const hoy = today();
  let r = await db.get(gp(`rates/${hoy}`)).catch(() => null);
  if (!r) r = await db.get(`exchangeRates/${hoy}`).catch(() => null);
  if (!r) {
    const last = await db.list(gp("rates"), { orderBy: ["fecha", "desc"], limit: 1 }).catch(() => []);
    const lastG = await db.list("exchangeRates", { orderBy: ["fecha", "desc"], limit: 1 }).catch(() => []);
    r = [last[0], lastG[0]].filter(Boolean).sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0] || null;
  }
  rateCache = r ? { tasa: Number(r.tasa), fecha: r.fecha, fuente: r.fuente || "manual", esHoy: r.fecha === hoy } : null;
  return rateCache;
}
export async function saveRate(tasa) {
  const hoy = today();
  const data = { fecha: hoy, tasa: round2(tasa), fuente: "BCV (manual)", registradoPor: session.user?.uid || null, ts: Date.now() };
  await db.set(gp(`rates/${hoy}`), data);
  rateCache = { tasa: data.tasa, fecha: hoy, fuente: data.fuente, esHoy: true };
  return rateCache;
}

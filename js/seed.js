// =====================================================================
// Datos de prueba (seed): 1 gimnasio, 4 planes, 30 socios en distintos
// estados, pagos del último mes, check-ins y 5 clases.
// Se usa automáticamente en modo demo y desde el panel del superadmin.
// Todos los nombres y datos son ficticios.
// =====================================================================
import { db } from "./core/backend.js";
import { today, addDays, randomToken, round2 } from "./core/util.js";
import { DEFAULT_ALERT_TEXTS, DEFAULT_RULES } from "./core/domain.js";

const NOMBRES = ["María", "José", "Daniela", "Luis", "Andrea", "Carlos", "Valentina", "Jesús", "Gabriela", "Miguel", "Fabiola", "Ricardo", "Paola", "Alejandro", "Mariana", "Héctor", "Yusmary", "Rafael", "Karla", "Óscar", "Isabel", "Diego", "Rosángela", "Eduardo", "Natalia", "Víctor", "Yelitza", "Samuel", "Patricia", "Kevin"];
const APELLIDOS = ["González", "Rodríguez", "Pérez", "Hernández", "García", "Martínez", "López", "Ramírez", "Sánchez", "Díaz", "Rojas", "Torres", "Mendoza", "Castillo", "Suárez", "Moreno", "Blanco", "Vargas", "Medina", "Guerrero"];
const PREFIJOS = ["0412", "0414", "0424", "0416", "0426"];
const OBJETIVOS = ["Bajar de peso", "Ganar masa muscular", "Salud y bienestar", "Preparación física", "Tonificar"];

// Generador pseudoaleatorio fijo para que el demo siempre se vea igual
function rng(seed = 7) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/**
 * Crea un gimnasio completo con datos de prueba.
 * @param {object} o - { gymId, nombre, ownerUid, ownerNombre, ownerEmail, extraOps }
 */
export async function seedGym({ gymId, nombre = "Titán Fitness Club", ownerUid = null, withMembers = true }) {
  const r = rng(11);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const hoy = today();
  const g = (p) => `gyms/${gymId}/${p}`;
  const ops = [];
  const set = (path, data) => ops.push({ op: "set", path, data });

  set(`gyms/${gymId}`, {
    nombre,
    logo: null,
    colores: { acento: "#ff6b2c" },
    direccion: "Av. Bolívar, C.C. Las Américas, nivel 1, Maracay",
    telefono: "0243-5551234",
    horario: { semana: "5:00 a. m. – 10:00 p. m.", sabado: "7:00 a. m. – 6:00 p. m.", domingo: "8:00 a. m. – 1:00 p. m." },
    planSistema: "pro",
    estadoSuscripcion: "activo",
    suscripcionVence: addDays(hoy, 24),
    datosPago: {
      pagoMovil: { banco: "Banco de Venezuela (0102)", telefono: "0414-5550000", cedula: "V-12345678", titular: "Titán Fitness C.A." },
      zelle: { correo: "pagos@titanfitness.example", titular: "Titan Fitness LLC" },
      binance: { id: "123456789", correo: "binance@titanfitness.example" },
    },
    configAlertas: { diasAnticipacion: 3, textos: DEFAULT_ALERT_TEXTS },
    reglamento: DEFAULT_RULES,
    aforoMax: 60,
    duracionVisitaMin: 90,
    creadoEn: Date.now(),
    ultimoUso: hoy,
  });

  // --- Planes ---
  const plans = [
    { id: "mensual", nombre: "Mensual libre", tipo: "mensual", precioUSD: 25, duracionDias: 30, clasesIncluidas: null, horarioPermitido: null, activo: true, orden: 1 },
    { id: "quincenal", nombre: "Quincenal", tipo: "quincenal", precioUSD: 15, duracionDias: 15, clasesIncluidas: null, horarioPermitido: null, activo: true, orden: 2 },
    { id: "manana", nombre: "Mensual mañanas", tipo: "mensual", precioUSD: 18, duracionDias: 30, clasesIncluidas: null, horarioPermitido: { desde: "05:00", hasta: "12:00" }, activo: true, orden: 3 },
    { id: "trimestral", nombre: "Trimestral", tipo: "trimestral", precioUSD: 65, duracionDias: 90, clasesIncluidas: null, horarioPermitido: null, activo: true, orden: 4 },
  ];
  plans.forEach(({ id, ...p }) => set(g(`plans/${id}`), p));

  // Tasa del día y de días anteriores
  let tasa = 47.8;
  for (let i = 32; i >= 0; i--) {
    tasa = round2(tasa * (1 + 0.002 + r() * 0.003));
    set(g(`rates/${addDays(hoy, -i)}`), { fecha: addDays(hoy, -i), tasa, fuente: "BCV (manual)", ts: Date.now() });
  }
  const rateOn = (d) => round2(tasa / Math.pow(1.0035, Math.max(0, -daysDiff(hoy, d))));

  // --- Clases (estructura para la Fase 2) ---
  const clases = [
    ["Spinning", "lunes", "06:30", 20], ["Funcional", "martes", "18:00", 16], ["Yoga", "miércoles", "07:00", 14],
    ["Cross training", "jueves", "19:00", 18], ["Bailoterapia", "sábado", "09:00", 30],
  ];
  clases.forEach(([nombreC, dia, hora, cupo], i) => set(g(`classes/clase${i + 1}`), { nombre: nombreC, dia, hora, duracionMin: 50, cupo, entrenadorUid: null, activo: true }));

  if (withMembers) {
    // Distribución de estados: vence en X días (negativo = vencido)
    const offsets = [28, 25, 22, 21, 19, 17, 15, 14, 12, 11, 9, 8, 6, 5, 4, 26, 18, // activos
      3, 2, 1, 0,                                      // por vencer
      -1, -3, -6, -12, -20, -45,                       // vencidos
      -2, -90,                                         // vencido e inactivo
      "congelado"];
    const usedNames = new Set();
    offsets.forEach((off, i) => {
      let nombreS;
      do { nombreS = `${pick(NOMBRES)} ${pick(APELLIDOS)}`; } while (usedNames.has(nombreS));
      usedNames.add(nombreS);
      const plan = i % 7 === 3 ? plans[2] : i % 9 === 4 ? plans[3] : i % 11 === 6 ? plans[1] : plans[0];
      const id = `socio${String(i + 1).padStart(2, "0")}`;
      const fechaVence = typeof off === "number" ? addDays(hoy, off) : addDays(hoy, 14);
      const fechaInicio = addDays(fechaVence, -plan.duracionDias);
      const deuda = [4, 9, 19].includes(i) ? [5, 10, 7][[4, 9, 19].indexOf(i)] : 0;
      const ced = 14000000 + Math.floor(r() * 16000000);
      const telefono = `${pick(PREFIJOS)}-${String(1000000 + Math.floor(r() * 8999999))}`;
      const ultimaVisita = typeof off === "number" && off >= -3 ? addDays(hoy, -Math.floor(r() * (i % 5 === 0 ? 14 : 4))) : addDays(hoy, typeof off === "number" ? Math.min(off, 0) - 2 : -6);
      set(g(`members/${id}`), {
        nombre: nombreS,
        nombreLower: nombreS.toLowerCase(),
        cedula: `V-${ced}`,
        telefono,
        correo: `${nombreS.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}.${i + 1}@correo.example`,
        nacimiento: `${1975 + Math.floor(r() * 30)}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`,
        fotoURL: null,
        contactoEmergencia: { nombre: `${pick(NOMBRES)} ${pick(APELLIDOS)}`, telefono: `${pick(PREFIJOS)}-${String(1000000 + Math.floor(r() * 8999999))}` },
        notasMedicas: i % 6 === 0 ? "Lesión antigua en rodilla derecha" : "",
        objetivo: pick(OBJETIVOS),
        planId: plan.id,
        fechaInicio,
        fechaVence,
        estado: off === "congelado" ? "congelado" : "activo",
        congeladoDesde: off === "congelado" ? addDays(hoy, -5) : null,
        deudaUSD: deuda,
        qrToken: randomToken(),
        ultimaVisita,
        creadoPor: ownerUid,
        creadoEn: Date.now() - (40 - i) * 86400000,
      });

      // Pago que originó el período actual (si cae en los últimos 35 días)
      if (typeof off === "number" && daysDiff(fechaInicio, hoy) <= 35 && daysDiff(fechaInicio, hoy) >= 0) {
        const metodo = ["pago_movil", "pago_movil", "zelle", "efectivo_usd", "binance", "punto", "transferencia", "efectivo_bs"][i % 8];
        const monto = round2(plan.precioUSD - deuda);
        const t = rateOn(fechaInicio);
        set(g(`payments/pago${i + 1}`), {
          memberId: id, memberNombre: nombreS, planId: plan.id, planNombre: plan.nombre, tipo: "renovacion",
          montoUSD: monto, tasa: t, montoBs: round2(monto * t), metodo,
          referencia: ["pago_movil", "transferencia", "punto"].includes(metodo) ? String(100000 + Math.floor(r() * 899999)) : metodo === "zelle" ? "ZL" + Math.floor(r() * 99999) : "",
          comprobanteURL: null, estado: "aprobado",
          fecha: fechaInicio, ts: tsOn(fechaInicio, 8 + (i % 11)),
          venceAntes: addDays(fechaInicio, 0), venceDespues: fechaVence, deudaGenerada: deuda,
          registradoPor: ownerUid, registradoNombre: "Recepción", aprobadoPor: ownerUid,
        });
      }
    });

    // Una solicitud de auto-registro pendiente
    set(g("signupRequests/sol1"), {
      nombre: "Andrés Blanco", cedula: "V-27654321", telefono: "0424-5557788", correo: "andres.blanco@correo.example",
      nacimiento: "1998-04-12", objetivo: "Ganar masa muscular", notasMedicas: "", contactoEmergencia: { nombre: "Carmen Blanco", telefono: "0414-5553344" },
      fotoURL: null, aceptoReglamento: true, uid: null, estado: "pendiente", ts: Date.now() - 1000 * 60 * 95,
    });

    // Un par de comprobantes por aprobar (reportados desde el portal)
    [["socio18", "pago_movil", 25, "045821"], ["socio22", "zelle", 25, "ZL77120"]].forEach(([mid, metodo, monto, ref], k) => {
      const t = rateOn(hoy);
      set(g(`payments/pend${k + 1}`), {
        memberId: mid, memberNombre: null, planId: "mensual", planNombre: "Mensual libre", tipo: "renovacion",
        montoUSD: monto, tasa: t, montoBs: round2(monto * t), metodo, referencia: ref,
        comprobanteURL: receiptMock(metodo, monto, ref, t), estado: "pendiente",
        fecha: hoy, ts: Date.now() - (k + 1) * 1000 * 60 * 47, reportadoPorSocio: true,
        registradoPor: null, aprobadoPor: null,
      });
    });

    // Check-ins de los últimos 14 días para el gráfico y el aforo
    let n = 0;
    for (let d = 13; d >= 0; d--) {
      const fecha = addDays(hoy, -d);
      const count = d === 0 ? 9 : 14 + Math.floor(r() * 18);
      for (let k = 0; k < count; k++) {
        const hour = [6, 6, 7, 7, 8, 12, 17, 18, 18, 19, 19, 20][Math.floor(r() * 12)];
        const mid = `socio${String(1 + Math.floor(r() * 26)).padStart(2, "0")}`;
        let ts = tsOn(fecha, hour, Math.floor(r() * 59));
        if (d === 0) ts = Date.now() - Math.floor(r() * 150) * 60000;
        set(g(`checkins/ci${++n}`), { memberId: mid, memberNombre: null, fecha, fechaHora: ts, ts, resultado: "permitido", tono: "ok", motivo: "Al día", registradoPor: ownerUid, metodo: "qr" });
      }
    }
  }

  // Completa nombres de socio en pagos/check-ins
  const names = Object.fromEntries(ops.filter((o) => o.path.includes("/members/")).map((o) => [o.path.split("/").pop(), o.data.nombre]));
  ops.forEach((o) => { if (o.data && "memberNombre" in o.data && !o.data.memberNombre) o.data.memberNombre = names[o.data.memberId] || ""; });

  await db.batch(ops);
  return { gymId, ops: ops.length };
}

function daysDiff(a, b) {
  const pa = a.split("-").map(Number), pb = b.split("-").map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
/** Milisegundos para una fecha y hora de Caracas (UTC-4) */
function tsOn(iso, hour = 9, min = 0) {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hour + 4, min);
}

/** Captura de comprobante ficticia, dibujada en canvas (solo demo) */
function receiptMock(metodo, monto, ref, tasa) {
  const c = document.createElement("canvas");
  c.width = 360; c.height = 560;
  const x = c.getContext("2d");
  x.fillStyle = "#f4f5f7"; x.fillRect(0, 0, 360, 560);
  x.fillStyle = metodo === "zelle" ? "#6d1ed4" : "#0b5ea8"; x.fillRect(0, 0, 360, 92);
  x.fillStyle = "#fff"; x.font = "600 20px Inter, sans-serif"; x.fillText(metodo === "zelle" ? "Zelle" : "Pago Móvil", 24, 54);
  x.fillStyle = "#1c7c3c"; x.beginPath(); x.arc(180, 160, 34, 0, Math.PI * 2); x.fill();
  x.strokeStyle = "#fff"; x.lineWidth = 6; x.beginPath(); x.moveTo(164, 160); x.lineTo(176, 172); x.lineTo(198, 148); x.stroke();
  x.fillStyle = "#222"; x.textAlign = "center"; x.font = "600 18px Inter, sans-serif"; x.fillText("Operación exitosa", 180, 230);
  x.font = "800 30px Inter, sans-serif";
  x.fillText(metodo === "zelle" ? `$${monto.toFixed(2)}` : `Bs ${(monto * tasa).toLocaleString("es-VE", { minimumFractionDigits: 2 })}`, 180, 280);
  x.textAlign = "left"; x.font = "15px Inter, sans-serif"; x.fillStyle = "#555";
  [["Referencia", ref], ["Fecha", today()], ["Destino", "Titán Fitness"], ["Concepto", "Mensualidad"]].forEach(([k, v], i) => {
    x.fillText(k, 30, 340 + i * 44); x.textAlign = "right"; x.fillStyle = "#111"; x.fillText(v, 330, 340 + i * 44); x.textAlign = "left"; x.fillStyle = "#555";
    x.fillStyle = "#e1e3e6"; x.fillRect(30, 354 + i * 44, 300, 1); x.fillStyle = "#555";
  });
  x.fillStyle = "#999"; x.font = "11px Inter, sans-serif"; x.fillText("Comprobante de ejemplo · modo demo", 30, 535);
  return c.toDataURL("image/jpeg", 0.75);
}

/**
 * Seed del MODO DEMO: crea las cuentas de prueba, el gimnasio y su personal.
 */
export async function seedDemo() {
  const gymId = "titan-fitness";
  const pw = "demo1234";
  const sa = await db.auth.createUserAsAdmin("superadmin@gymcontrol.demo", pw);
  const owner = await db.auth.createUserAsAdmin("dueno@titan.demo", pw);
  const rec = await db.auth.createUserAsAdmin("recepcion@titan.demo", pw);
  const socio = await db.auth.createUserAsAdmin("socio@titan.demo", pw);
  await db.batch([
    { op: "set", path: `superadmins/${sa}`, data: { nombre: "Salvador", email: "superadmin@gymcontrol.demo" } },
    { op: "set", path: `userIndex/${owner}`, data: { gymId, role: "owner", nombre: "Ramón Castillo", email: "dueno@titan.demo" } },
    { op: "set", path: `userIndex/${rec}`, data: { gymId, role: "reception", nombre: "Yulimar Suárez", email: "recepcion@titan.demo" } },
    { op: "set", path: `userIndex/${socio}`, data: { gymId, role: "member", memberId: "socio01", nombre: "Socio de prueba", email: "socio@titan.demo" } },
    { op: "set", path: `gyms/${gymId}/staff/${owner}`, data: { nombre: "Ramón Castillo", email: "dueno@titan.demo", role: "owner", activo: true, creadoEn: Date.now() } },
    { op: "set", path: `gyms/${gymId}/staff/${rec}`, data: { nombre: "Yulimar Suárez", email: "recepcion@titan.demo", role: "reception", activo: true, creadoEn: Date.now() } },
  ]);
  await seedGym({ gymId, ownerUid: owner });
  // El socio de prueba queda vinculado a socio01
  await db.update(`gyms/${gymId}/members/socio01`, { uid: socio, correo: "socio@titan.demo" });
  // Segundo gimnasio vacío para el panel del superadmin
  await db.batch([{ op: "set", path: "gyms/iron-box-valencia", data: { nombre: "Iron Box Valencia", colores: { acento: "#3ddc97" }, planSistema: "box", estadoSuscripcion: "activo", suscripcionVence: addDays(today(), 3), ultimoUso: addDays(today(), -9), creadoEn: Date.now(), direccion: "Valencia", configAlertas: { diasAnticipacion: 3, textos: DEFAULT_ALERT_TEXTS }, reglamento: DEFAULT_RULES } }]);
  db.flush?.();
}

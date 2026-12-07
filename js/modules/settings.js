// =====================================================================
// Configuración del gimnasio: datos, logo y colores, datos de pago,
// reglamento, textos de alertas y usuarios con sus roles.
// =====================================================================
import { db } from "../core/backend.js";
import { session, gp, auditOp, applyTheme } from "../core/session.js";
import { icon, modal, toast, busy, compressImage, confirmDialog, friendlyError, empty } from "../core/ui.js";
import { esc, initials, isEmail, normTelefono, normCedula, randomToken } from "../core/util.js";
import { ROLES, DEFAULT_ALERT_TEXTS, DEFAULT_RULES } from "../core/domain.js";

const ACCENTS = ["#ff6b2c", "#ff3d5a", "#f5b700", "#3ddc97", "#22c3e6", "#5b7cff", "#a86bff", "#ff5cc8", "#e8e4da"];
const ALERT_LABELS = {
  bienvenida: "Bienvenida (con link del portal)", faltan3: "Faltan días para vencer", venceHoy: "Vence hoy", vencido3: "3 días vencido",
  pagoAprobado: "Pago aprobado", pagoRechazado: "Pago rechazado", inactivo10: "10 días sin asistir", vencido30: "30 días vencido", cumpleanos: "Cumpleaños",
};

export async function render(view) {
  view.setTitle("Configuración");
  const gym = (await db.get(gp())) || {};
  session.gym = gym;
  const sec = [["general", "Gimnasio", "building-2"], ["marca", "Logo y colores", "palette"], ["pagos", "Datos de pago", "wallet"], ["reglamento", "Reglamento", "scroll-text"], ["alertas", "Mensajes y alertas", "bell"], ["usuarios", "Usuarios y roles", "users"]];

  view.el.innerHTML = `
    <div class="page-head"><div><h1>Configuración</h1><p>Lo que ves aquí lo ven tus socios en su portal y en sus recibos.</p></div></div>
    <div class="settings-grid">
      <nav class="settings-nav">${sec.map(([k, l, ic], i) => `<a href="#" data-sec="${k}" class="${i === 0 ? "on" : ""}">${icon(ic, "i-sm")}${l}</a>`).join("")}</nav>
      <div class="stack" data-sections></div>
    </div>`;
  const box = view.el.querySelector("[data-sections]");
  const dp = gym.datosPago || {};
  const textos = { ...DEFAULT_ALERT_TEXTS, ...(gym.configAlertas?.textos || {}) };

  box.innerHTML = `
  <section class="panel" id="sec-general"><div class="panel-head"><h2>Gimnasio</h2></div><form class="panel-body stack" data-form="general">
    <div class="grid-2">
      <div class="field span-2"><label for="g-n">Nombre</label><input id="g-n" class="input" value="${esc(gym.nombre || "")}"></div>
      <div class="field span-2"><label for="g-d">Dirección</label><input id="g-d" class="input" value="${esc(gym.direccion || "")}"></div>
      <div class="field"><label for="g-t">Teléfono</label><input id="g-t" class="input" inputmode="tel" value="${esc(gym.telefono || "")}"></div>
      <div class="field"><label for="g-a">Aforo máximo</label><input id="g-a" class="input tnum" inputmode="numeric" value="${gym.aforoMax || ""}"></div>
      <div class="field"><label for="g-h1">Horario lunes a viernes</label><input id="g-h1" class="input" value="${esc(gym.horario?.semana || "")}" placeholder="5:00 a. m. – 10:00 p. m."></div>
      <div class="field"><label for="g-h2">Sábado</label><input id="g-h2" class="input" value="${esc(gym.horario?.sabado || "")}"></div>
      <div class="field"><label for="g-h3">Domingo</label><input id="g-h3" class="input" value="${esc(gym.horario?.domingo || "")}" placeholder="Cerrado"></div>
      <div class="field"><label for="g-v">Minutos promedio por visita</label><input id="g-v" class="input tnum" inputmode="numeric" value="${gym.duracionVisitaMin || 90}"><span class="hint">Para calcular el aforo actual.</span></div>
    </div>
    <div class="form-actions"><button class="btn primary">Guardar</button></div></form></section>

  <section class="panel" id="sec-marca"><div class="panel-head"><h2>Logo y colores</h2></div><form class="panel-body stack" data-form="marca">
    <div class="logo-drop"><span class="gym-logo" data-logo-prev>${gym.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym.nombre))}</span>
      <div class="stack-sm"><label class="btn" style="position:relative">${icon("image-up")}Subir logo<input type="file" accept="image/*" data-logo style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
      <span class="hint small muted">Cuadrado, idealmente sobre fondo de color.</span></div></div>
    <div class="field"><span class="label">Color de acento</span>
      <div class="swatches">${ACCENTS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${(gym.colores?.acento || "#ff6b2c") === c}"></button>`).join("")}
      <input type="color" class="color-input" data-custom value="${gym.colores?.acento || "#ff6b2c"}" aria-label="Color personalizado"></div>
      <span class="hint">Toda la interfaz (botones, menú, QR del socio) toma este color.</span></div>
    <div class="form-actions"><button class="btn primary">Guardar</button></div></form></section>

  <section class="panel" id="sec-pagos"><div class="panel-head"><h2>Datos de pago</h2><span class="muted small">Los socios los ven al reportar un pago</span></div><form class="panel-body stack" data-form="pagos">
    <p class="section-title">Pago móvil</p>
    <div class="grid-2">
      <div class="field"><label for="p-b">Banco</label><input id="p-b" class="input" value="${esc(dp.pagoMovil?.banco || "")}" placeholder="Banco de Venezuela (0102)"></div>
      <div class="field"><label for="p-t">Teléfono</label><input id="p-t" class="input" inputmode="tel" value="${esc(dp.pagoMovil?.telefono || "")}"></div>
      <div class="field"><label for="p-c">Cédula o RIF</label><input id="p-c" class="input" value="${esc(dp.pagoMovil?.cedula || "")}"></div>
      <div class="field"><label for="p-ti">Titular</label><input id="p-ti" class="input" value="${esc(dp.pagoMovil?.titular || "")}"></div>
    </div>
    <p class="section-title">Zelle</p>
    <div class="grid-2"><div class="field"><label for="z-c">Correo</label><input id="z-c" class="input" type="email" value="${esc(dp.zelle?.correo || "")}"></div><div class="field"><label for="z-t">Titular</label><input id="z-t" class="input" value="${esc(dp.zelle?.titular || "")}"></div></div>
    <p class="section-title">Binance</p>
    <div class="grid-2"><div class="field"><label for="b-i">Pay ID</label><input id="b-i" class="input" value="${esc(dp.binance?.id || "")}"></div><div class="field"><label for="b-c">Correo</label><input id="b-c" class="input" type="email" value="${esc(dp.binance?.correo || "")}"></div></div>
    <div class="form-actions"><button class="btn primary">Guardar</button></div></form></section>

  <section class="panel" id="sec-reglamento"><div class="panel-head"><h2>Reglamento</h2><span class="muted small">Se acepta al auto-registrarse</span></div><form class="panel-body stack" data-form="reglamento">
    <textarea class="textarea" id="r-t" rows="10" style="min-height:220px">${esc(gym.reglamento || DEFAULT_RULES)}</textarea>
    <div class="form-actions"><button class="btn primary">Guardar</button></div></form></section>

  <section class="panel" id="sec-alertas"><div class="panel-head"><h2>Mensajes y alertas</h2></div><form class="panel-body stack" data-form="alertas">
    <div class="field" style="max-width:280px"><label for="a-d">Avisar cuántos días antes del vencimiento</label><input id="a-d" class="input tnum" inputmode="numeric" value="${gym.configAlertas?.diasAnticipacion || 3}"></div>
    <p class="small muted">Variables: <span class="mono">{nombre}</span> <span class="mono">{gym}</span> <span class="mono">{fecha}</span> <span class="mono">{monto}</span> <span class="mono">{link}</span>. Estos textos se usan al enviar por WhatsApp; el envío automático diario llega en la Fase 2.</p>
    ${Object.entries(ALERT_LABELS).map(([k, l]) => `<div class="field"><label for="al-${k}">${l}</label><textarea id="al-${k}" class="textarea" rows="2" style="min-height:64px" data-alert="${k}">${esc(textos[k])}</textarea></div>`).join("")}
    <div class="form-actions"><button type="button" class="btn ghost" data-reset-alerts>Restaurar textos</button><button class="btn primary">Guardar</button></div></form></section>

  <section class="panel" id="sec-usuarios"><div class="panel-head"><h2 class="grow">Usuarios y roles</h2><button class="btn sm primary" data-add-staff>${icon("user-plus", "i-sm")}Agregar</button></div>
    <div class="panel-body" style="padding-top:8px"><p class="small muted" style="margin-bottom:10px"><b>Recepción</b>: socios, cobros, comprobantes y check-in; no ve ganancias, no cambia precios, no anula pagos. <b>Entrenador</b>: sus clases y alumnos (Fase 2); no ve pagos.</p></div>
    <div class="list" data-staff></div></section>`;

  // Navegación entre secciones
  view.el.querySelector(".settings-nav").addEventListener("click", (e) => {
    const a = e.target.closest("[data-sec]"); if (!a) return;
    e.preventDefault();
    view.el.querySelectorAll("[data-sec]").forEach((x) => x.classList.toggle("on", x === a));
    const t = box.querySelector(`#sec-${a.dataset.sec}`);
    window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 80, behavior: "smooth" });
  });

  const v = (id) => box.querySelector(id).value.trim();
  const saveGym = async (btn, data, accion, antes) => busy(btn, async () => {
    try {
      await db.batch([{ op: "update", path: gp(), data }, auditOp(accion, { entidad: "gyms", entidadId: session.gymId, antes, despues: data })]);
      Object.assign(session.gym, data);
      toast("Cambios guardados.");
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });

  // General
  box.querySelector('[data-form="general"]').onsubmit = (e) => {
    e.preventDefault();
    if (!v("#g-n")) return toast("El nombre es obligatorio.", "warn");
    const data = { nombre: v("#g-n"), direccion: v("#g-d"), telefono: v("#g-t"), aforoMax: parseInt(v("#g-a"), 10) || null, duracionVisitaMin: parseInt(v("#g-v"), 10) || 90, horario: { semana: v("#g-h1"), sabado: v("#g-h2"), domingo: v("#g-h3") } };
    saveGym(e.submitter, data, "editar_gimnasio", { nombre: gym.nombre });
    document.querySelectorAll(".rail-gym .name").forEach((n) => (n.textContent = data.nombre));
  };

  // Marca
  let logo = gym.logo || null, accent = gym.colores?.acento || "#ff6b2c";
  box.querySelector("[data-logo]").onchange = async (e) => {
    try {
      logo = await compressImage(e.target.files[0], { maxSide: 256, square: true, quality: 0.85 });
      box.querySelector("[data-logo-prev]").innerHTML = `<img src="${logo}" alt="">`;
    } catch (ex) { toast(ex.message, "bad"); }
  };
  const pickColor = (c) => {
    accent = c;
    box.querySelectorAll("[data-color]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.color === c));
    applyTheme({ colores: { acento: c } });
  };
  box.querySelectorAll("[data-color]").forEach((b) => (b.onclick = () => pickColor(b.dataset.color)));
  box.querySelector("[data-custom]").oninput = (e) => pickColor(e.target.value);
  box.querySelector('[data-form="marca"]').onsubmit = async (e) => {
    e.preventDefault();
    const url = logo && logo.startsWith("data:") ? await db.uploadImage(`gyms/${session.gymId}/logo.jpg`, logo) : logo;
    await saveGym(e.submitter, { logo: url, colores: { acento: accent } }, "editar_marca", { colores: gym.colores });
    document.querySelectorAll(".gym-logo").forEach((n) => (n.innerHTML = url ? `<img src="${esc(url)}" alt="">` : esc(initials(gym.nombre))));
  };

  // Pagos
  box.querySelector('[data-form="pagos"]').onsubmit = (e) => {
    e.preventDefault();
    const tel = v("#p-t");
    if (tel && !normTelefono(tel)) return toast("El teléfono de pago móvil no es válido.", "warn");
    if (v("#z-c") && !isEmail(v("#z-c"))) return toast("El correo de Zelle no es válido.", "warn");
    const data = { datosPago: {
      pagoMovil: { banco: v("#p-b"), telefono: tel ? normTelefono(tel) : "", cedula: v("#p-c"), titular: v("#p-ti") },
      zelle: { correo: v("#z-c"), titular: v("#z-t") },
      binance: { id: v("#b-i"), correo: v("#b-c") },
    } };
    saveGym(e.submitter, data, "editar_datos_pago", { datosPago: gym.datosPago || null });
  };

  // Reglamento
  box.querySelector('[data-form="reglamento"]').onsubmit = (e) => { e.preventDefault(); saveGym(e.submitter, { reglamento: v("#r-t") }, "editar_reglamento", null); };

  // Alertas
  box.querySelector("[data-reset-alerts]").onclick = () => Object.entries(DEFAULT_ALERT_TEXTS).forEach(([k, t]) => (box.querySelector(`[data-alert="${k}"]`).value = t));
  box.querySelector('[data-form="alertas"]').onsubmit = (e) => {
    e.preventDefault();
    const t = {}; box.querySelectorAll("[data-alert]").forEach((x) => (t[x.dataset.alert] = x.value.trim()));
    saveGym(e.submitter, { configAlertas: { diasAnticipacion: parseInt(v("#a-d"), 10) || 3, textos: t } }, "editar_alertas", null);
  };

  // Usuarios
  const staffBox = box.querySelector("[data-staff]");
  const unsub = db.watch(gp("staff"), {}, (rows) => {
    rows.sort((a, b) => (a.role > b.role ? 1 : -1));
    staffBox.innerHTML = rows.length ? rows.map((s) => `<div class="list-row" style="cursor:default;${s.activo === false ? "opacity:.5" : ""}">
      <span class="avatar">${esc(initials(s.nombre))}</span>
      <div class="grow"><div class="primary-text">${esc(s.nombre)} ${s.id === session.user.uid ? '<span class="muted small">(tú)</span>' : ""}</div><div class="secondary-text">${esc(s.email)}</div></div>
      <span class="pill ${s.role === "owner" ? "accent" : ""}">${ROLES[s.role]}</span>
      ${s.id !== session.user.uid ? `<button class="btn sm ${s.activo === false ? "" : "danger"}" data-toggle="${s.id}">${s.activo === false ? "Reactivar" : "Desactivar"}</button>` : ""}
    </div>`).join("") : empty({ icon: "users", title: "Sin usuarios", text: "" });
  });
  staffBox.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-toggle]"); if (!b) return;
    const s = await db.get(gp(`staff/${b.dataset.toggle}`));
    const off = s.activo !== false;
    if (off && !(await confirmDialog({ title: "Desactivar usuario", text: `${esc(s.nombre)} ya no podrá entrar al sistema.`, ok: "Desactivar", danger: true }))) return;
    await db.batch([{ op: "update", path: gp(`staff/${s.id}`), data: { activo: !off } }, auditOp(off ? "desactivar_usuario" : "reactivar_usuario", { entidad: "staff", entidadId: s.id })]);
    toast(off ? "Usuario desactivado." : "Usuario reactivado.");
  });
  box.querySelector("[data-add-staff]").onclick = openStaffForm;

  return unsub;
}

function openStaffForm() {
  const pw = randomToken(6).replace(/[-_]/g, "x").slice(0, 8);
  const m = modal({
    title: "Agregar usuario", size: "narrow",
    body: `<form class="stack" novalidate>
      <div class="field"><label for="s-n">Nombre</label><input id="s-n" class="input"></div>
      <div class="field"><label for="s-e">Correo</label><input id="s-e" class="input" type="email" autocomplete="off"></div>
      <div class="field"><label for="s-r">Rol</label><select id="s-r" class="select"><option value="reception">Recepción</option><option value="trainer">Entrenador</option><option value="owner">Dueño (acceso total)</option></select></div>
      <div class="field"><label for="s-p">Contraseña inicial</label><input id="s-p" class="input mono" value="${pw}"><span class="hint">Entrégasela a la persona; podrá cambiarla con “¿Olvidaste tu contraseña?”.</span></div>
    </form>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-save>Crear usuario</button>`,
  });
  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    const f = m.el.querySelector("form");
    const nombre = f.querySelector("#s-n").value.trim(), email = f.querySelector("#s-e").value.trim().toLowerCase(), role = f.querySelector("#s-r").value, pass = f.querySelector("#s-p").value;
    if (!nombre) return toast("Escribe el nombre.", "warn");
    if (!isEmail(email)) return toast("El correo no es válido.", "warn");
    if (pass.length < 6) return toast("La contraseña debe tener al menos 6 caracteres.", "warn");
    try {
      const uid = await db.auth.createUserAsAdmin(email, pass);
      await db.batch([
        { op: "set", path: gp(`staff/${uid}`), data: { nombre, email, role, activo: true, creadoEn: Date.now(), creadoPor: session.user.uid } },
        { op: "set", path: `userIndex/${uid}`, data: { gymId: session.gymId, role, nombre, email } },
        auditOp("crear_usuario", { entidad: "staff", entidadId: uid, despues: { nombre, email, role } }),
      ]);
      m.close();
      toast(`${nombre} ya puede entrar con ${email}.`);
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

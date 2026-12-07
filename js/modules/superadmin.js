// =====================================================================
// Panel del superadmin (dueño de la plataforma): gimnasios, crear
// gimnasio con su dueño, suspender/reactivar, ver último uso.
// =====================================================================
import { db } from "../core/backend.js";
import { session, enterGym } from "../core/session.js";
import { icon, modal, toast, busy, confirmDialog, empty, skeletonRows, friendlyError } from "../core/ui.js";
import { esc, initials, today, addDays, daysBetween, fmtDate, isEmail, randomToken, norm } from "../core/util.js";
import { DEFAULT_ALERT_TEXTS, DEFAULT_RULES } from "../core/domain.js";

const SYS_PLANS = { basico: "Básico", pro: "Pro", box: "Box" };

export async function render(view) {
  view.setTitle("Plataforma");
  view.setActions(`<button class="btn primary" data-new>${icon("plus")}<span class="hide-m">Nuevo gimnasio</span></button>`);
  document.querySelector(".topbar [data-new]").onclick = openCreate;

  view.el.innerHTML = `
    <div class="page-head"><div><h1>Gimnasios</h1><p data-sub>Cargando…</p></div></div>
    <section class="panel"><div class="table-wrap" data-body>${skeletonRows(4)}</div></section>`;

  const unsub = db.watch("gyms", {}, (gyms) => {
    const hoy = today();
    gyms.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    const active = gyms.filter((g) => g.estadoSuscripcion !== "suspendido").length;
    view.el.querySelector("[data-sub]").textContent = `${gyms.length} gimnasios · ${active} activos`;
    const body = view.el.querySelector("[data-body]");
    if (!gyms.length) { body.innerHTML = empty({ icon: "building-2", title: "Aún no hay gimnasios", text: "Crea el primero con su dueño.", action: `<button class="btn primary" onclick="document.querySelector('.topbar [data-new]').click()">${icon("plus")}Nuevo gimnasio</button>` }); return; }
    body.innerHTML = `<table class="table"><thead><tr><th>Gimnasio</th><th class="hide-m">Plan</th><th>Suscripción</th><th class="hide-m">Último uso</th><th class="r">Acciones</th></tr></thead><tbody>
      ${gyms.map((g) => {
        const susp = g.estadoSuscripcion === "suspendido";
        const dv = g.suscripcionVence ? daysBetween(hoy, g.suscripcionVence) : null;
        const idle = g.ultimoUso ? daysBetween(g.ultimoUso, hoy) : null;
        return `<tr data-id="${g.id}">
          <td><div class="row"><span class="gym-logo" style="width:34px;height:34px;border-radius:10px;font-size:12px;background:${esc(g.colores?.acento || "#ff6b2c")}">${g.logo ? `<img src="${esc(g.logo)}" alt="">` : esc(initials(g.nombre))}</span><div><div style="font-weight:650">${esc(g.nombre)}</div><div class="xs muted">${esc(g.direccion || g.id)}</div></div></div></td>
          <td class="hide-m">${SYS_PLANS[g.planSistema] || "—"}</td>
          <td>${susp ? `<span class="pill bad">${icon("lock")}Suspendido</span>` : dv !== null && dv <= 5 ? `<span class="pill warn">${icon("clock-alert")}${dv < 0 ? "Vencida" : `Vence en ${dv} d`}</span>` : `<span class="pill ok">${icon("circle-check")}Activa</span>`}<div class="xs muted" style="margin-top:4px">${g.suscripcionVence ? "hasta " + fmtDate(g.suscripcionVence) : ""}</div></td>
          <td class="hide-m">${g.ultimoUso ? `${idle === 0 ? "Hoy" : idle === 1 ? "Ayer" : `Hace ${idle} días`}${idle >= 7 ? ` <span class="pill warn" style="height:22px">${icon("triangle-alert")}sin uso</span>` : ""}` : '<span class="muted">Nunca</span>'}</td>
          <td class="r"><div class="row" style="justify-content:flex-end;gap:6px">
            <button class="btn sm" data-enter="${g.id}">${icon("log-in", "i-sm")}Entrar</button>
            <button class="btn sm ghost icon" data-edit="${g.id}" aria-label="Editar suscripción">${icon("pencil", "i-sm")}</button>
            <button class="btn sm ${susp ? "" : "danger"}" data-toggle="${g.id}">${susp ? "Reactivar" : "Suspender"}</button>
          </div></td></tr>`;
      }).join("")}</tbody></table>`;
  });

  view.el.addEventListener("click", async (e) => {
    const en = e.target.closest("[data-enter]");
    if (en) { await enterGym(en.dataset.enter); document.querySelector(".shell")?.remove(); location.hash = "#/inicio"; return; }
    const tg = e.target.closest("[data-toggle]");
    if (tg) {
      const g = await db.get(`gyms/${tg.dataset.toggle}`);
      const susp = g.estadoSuscripcion === "suspendido";
      const ok = await confirmDialog({ title: susp ? "Reactivar gimnasio" : "Suspender gimnasio", text: susp ? `${esc(g.nombre)} vuelve a tener acceso.` : `Nadie de ${esc(g.nombre)} podrá usar el sistema (personal ni socios) hasta que lo reactives. Los datos se conservan.`, ok: susp ? "Reactivar" : "Suspender", danger: !susp });
      if (!ok) return;
      await db.batch([
        { op: "update", path: `gyms/${g.id}`, data: { estadoSuscripcion: susp ? "activo" : "suspendido" } },
        { op: "set", path: `gyms/${g.id}/auditLog/${db.newId("x")}`, data: { accion: susp ? "reactivar_gimnasio" : "suspender_gimnasio", entidad: "gyms", entidadId: g.id, usuarioUid: session.user.uid, usuarioNombre: session.nombre, rol: "superadmin", ts: Date.now(), fecha: today(), antes: { estadoSuscripcion: g.estadoSuscripcion }, despues: { estadoSuscripcion: susp ? "activo" : "suspendido" } } },
      ]);
      toast(susp ? "Gimnasio reactivado." : "Gimnasio suspendido.", "info");
      return;
    }
    const ed = e.target.closest("[data-edit]");
    if (ed) openSubscription(await db.get(`gyms/${ed.dataset.edit}`));
  });
  return unsub;
}

function openSubscription(g) {
  const m = modal({
    title: `Suscripción · ${esc(g.nombre)}`, size: "narrow",
    body: `<div class="stack">
      <div class="field"><label for="s-p">Plan del sistema</label><select id="s-p" class="select">${Object.entries(SYS_PLANS).map(([k, l]) => `<option value="${k}" ${g.planSistema === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label for="s-v">Pagado hasta</label><input id="s-v" class="input" type="date" value="${g.suscripcionVence || ""}"></div>
      <div class="row wrap">${[30, 90, 365].map((d) => `<button class="btn sm" data-add="${d}">+${d} días</button>`).join("")}</div>
    </div>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
  });
  m.el.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => {
    const inp = m.el.querySelector("#s-v");
    const base = inp.value && inp.value > today() ? inp.value : today();
    inp.value = addDays(base, +b.dataset.add);
  }));
  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    await db.update(`gyms/${g.id}`, { planSistema: m.el.querySelector("#s-p").value, suscripcionVence: m.el.querySelector("#s-v").value || null });
    m.close(); toast("Suscripción actualizada.");
  });
}

function openCreate() {
  const pw = randomToken(6).replace(/[-_]/g, "x").slice(0, 8);
  const m = modal({
    title: "Nuevo gimnasio",
    body: `<form class="stack" novalidate>
      <div class="grid-2">
        <div class="field span-2"><label for="c-n">Nombre del gimnasio</label><input id="c-n" class="input" placeholder="Ej. Power House Maracay"></div>
        <div class="field"><label for="c-id">Identificador</label><input id="c-id" class="input mono" placeholder="power-house"><span class="hint">Va en el link de registro. Solo letras, números y guiones.</span></div>
        <div class="field"><label for="c-p">Plan del sistema</label><select id="c-p" class="select"><option value="basico">Básico</option><option value="pro" selected>Pro</option><option value="box">Box</option></select></div>
      </div>
      <p class="section-title">Dueño del gimnasio</p>
      <div class="grid-2">
        <div class="field"><label for="c-on">Nombre</label><input id="c-on" class="input"></div>
        <div class="field"><label for="c-oe">Correo</label><input id="c-oe" class="input" type="email" autocomplete="off"></div>
        <div class="field"><label for="c-op">Contraseña inicial</label><input id="c-op" class="input mono" value="${pw}"></div>
      </div>
      <label class="check"><input type="checkbox" data-seed> Cargar datos de prueba (4 planes, 30 socios, pagos y clases) para hacer una demostración</label>
    </form>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-save>Crear gimnasio</button>`,
  });
  const f = m.el.querySelector("form");
  const nameIn = f.querySelector("#c-n"), idIn = f.querySelector("#c-id");
  nameIn.oninput = () => { if (!idIn.dataset.touched) idIn.value = norm(nameIn.value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); };
  idIn.oninput = () => (idIn.dataset.touched = "1");

  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    const nombre = nameIn.value.trim(), gymId = idIn.value.trim();
    const on = f.querySelector("#c-on").value.trim(), oe = f.querySelector("#c-oe").value.trim().toLowerCase(), op = f.querySelector("#c-op").value;
    if (!nombre) return toast("Escribe el nombre del gimnasio.", "warn");
    if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(gymId)) return toast("El identificador debe tener al menos 3 caracteres: letras minúsculas, números y guiones.", "warn");
    if (await db.get(`gyms/${gymId}`)) return toast("Ya existe un gimnasio con ese identificador.", "warn");
    if (!on || !isEmail(oe)) return toast("Escribe el nombre y un correo válido del dueño.", "warn");
    if (op.length < 6) return toast("La contraseña debe tener al menos 6 caracteres.", "warn");
    try {
      const planSistema = f.querySelector("#c-p").value;
      if (f.querySelector("[data-seed]").checked) {
        const { seedGym } = await import("../seed.js");
        await seedGym({ gymId, nombre, ownerUid: session.user.uid });
        await db.update(`gyms/${gymId}`, { planSistema, ultimoUso: null });
      } else {
        await db.set(`gyms/${gymId}`, {
          nombre, logo: null, colores: { acento: "#ff6b2c" }, direccion: "", telefono: "", horario: {}, planSistema, estadoSuscripcion: "activo",
          suscripcionVence: addDays(today(), 30), datosPago: {}, configAlertas: { diasAnticipacion: 3, textos: DEFAULT_ALERT_TEXTS }, reglamento: DEFAULT_RULES,
          aforoMax: null, duracionVisitaMin: 90, creadoEn: Date.now(), ultimoUso: null,
        });
        await db.batch([
          ["mensual", "Mensual", "mensual", 25, 30], ["quincenal", "Quincenal", "quincenal", 15, 15], ["diario", "Pase diario", "diario", 3, 1], ["trimestral", "Trimestral", "trimestral", 65, 90],
        ].map(([id, n, t, p, d], i) => ({ op: "set", path: `gyms/${gymId}/plans/${id}`, data: { nombre: n, tipo: t, precioUSD: p, duracionDias: d, clasesIncluidas: null, horarioPermitido: null, activo: true, orden: i + 1 } })));
      }
      // La cuenta del dueño se crea al final: si algo falla antes, no queda un usuario huérfano
      const uid = await db.auth.createUserAsAdmin(oe, op);
      await db.batch([
        { op: "set", path: `gyms/${gymId}/staff/${uid}`, data: { nombre: on, email: oe, role: "owner", activo: true, creadoEn: Date.now(), creadoPor: session.user.uid } },
        { op: "set", path: `userIndex/${uid}`, data: { gymId, role: "owner", nombre: on, email: oe } },
      ]);
      m.close();
      toast(`${nombre} creado. El dueño entra con ${oe}.`);
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

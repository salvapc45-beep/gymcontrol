// =====================================================================
// Socios: lista con búsqueda y filtros, ficha completa, alta/edición,
// congelar, QR, invitación al portal, solicitudes de auto-registro
// e importación desde Excel.
// =====================================================================
import { db } from "../core/backend.js";
import { session, can, gp, auditOp } from "../core/session.js";
import { icon, avatar, statePill, payPill, modal, toast, confirmDialog, busy, empty, errorBox, skeletonRows, compressImage, friendlyError } from "../core/ui.js";
import { today, addDays, daysBetween, fmtDate, fmtDateTime, usd, esc, norm, debounce, normCedula, normTelefono, isEmail, randomToken, loadScript, fillTemplate, round2 } from "../core/util.js";
import { computeState, daysLeft, STATES, PLAN_TYPES, METHODS, qrPayload, DEFAULT_ALERT_TEXTS } from "../core/domain.js";
import { openChargeDialog, openPaymentDetail } from "./payments.js";
import { sendWhatsApp } from "../core/whatsapp.js";
import { qrSvg } from "./qr.js";

let cache = { members: [], plans: [] };

export async function render(view, params, query) {
  view.setTitle("Socios");
  const editable = can.editMembers();
  view.setActions(editable ? `<button class="btn primary" data-new>${icon("user-plus")}<span class="hide-m">Nuevo socio</span></button>` : "");
  document.querySelector(".topbar [data-new]")?.addEventListener("click", () => openMemberForm());

  let filter = query.get("estado") || "todos";
  let onlyDebt = query.get("deuda") === "1";
  let q = "";
  let unsub, unsubReq, requests = [];

  view.el.innerHTML = `
    <div class="page-head"><div><h1>Socios</h1><p data-sub>Cargando…</p></div>
      ${editable ? `<div class="row"><button class="btn" data-import>${icon("file-spreadsheet")}<span class="hide-m">Importar Excel</span></button><button class="btn" data-link>${icon("qr-code")}<span class="hide-m">Link de registro</span></button></div>` : ""}
    </div>
    <div data-requests></div>
    <div class="toolbar"><div class="input-group">${icon("search")}<input class="input" data-q placeholder="Buscar por nombre, cédula o teléfono" type="search" autocomplete="off"></div></div>
    <div class="filters" data-filters></div>
    <section class="panel"><div class="list" data-list>${skeletonRows(8)}</div></section>`;

  const list = view.el.querySelector("[data-list]");
  const filtersEl = view.el.querySelector("[data-filters]");

  const plansP = db.list(gp("plans")).then((p) => (cache.plans = p));

  unsub = db.watch(gp("members"), {}, async (rows) => {
    await plansP;
    rows.forEach((m) => (m._st = computeState(m)));
    cache.members = rows;
    draw();
    if (params[0]) { const id = params[0]; params = []; openMemberDrawer(id, view); }
  });
  if (editable) {
    unsubReq = db.watch(gp("signupRequests"), { where: [["estado", "==", "pendiente"]] }, (rows) => { requests = rows; drawRequests(); });
  }

  function draw() {
    const all = cache.members;
    const counts = { todos: all.length };
    Object.keys(STATES).forEach((s) => (counts[s] = all.filter((m) => m._st === s).length));
    const debtN = all.filter((m) => +m.deudaUSD > 0).length;
    view.el.querySelector("[data-sub]").textContent = `${all.length} socios · ${counts.activo} activos · ${counts.por_vencer} por vencer · ${counts.vencido} vencidos`;
    filtersEl.innerHTML = [["todos", "Todos"], ["activo"], ["por_vencer"], ["vencido"], ["congelado"], ["inactivo"]]
      .map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${filter === k && !onlyDebt}">${l || STATES[k].label} <span class="count">${counts[k] || 0}</span></button>`).join("")
      + `<button class="chip" data-debt aria-pressed="${onlyDebt}">${icon("hand-coins", "i-sm")}Con deuda <span class="count">${debtN}</span></button>`;

    const t = norm(q).trim();
    let rows = all.filter((m) => (filter === "todos" || m._st === filter) && (!onlyDebt || +m.deudaUSD > 0));
    if (t) rows = rows.filter((m) => norm(`${m.nombre} ${m.cedula} ${m.telefono} ${m.correo}`).includes(t) || String(m.cedula).replace(/\D/g, "").includes(t.replace(/\D/g, "") || "§"));
    rows.sort((a, b) => (filter === "todos" ? a.nombre.localeCompare(b.nombre, "es") : (a.fechaVence || "") < (b.fechaVence || "") ? -1 : 1));

    if (!all.length) {
      list.innerHTML = empty({ icon: "users", title: "Aún no hay socios", text: "Registra tu primer socio o importa tu lista desde Excel.", action: editable ? `<button class="btn primary" data-new-empty>${icon("user-plus")}Registrar socio</button>` : "" });
      list.querySelector("[data-new-empty]")?.addEventListener("click", () => openMemberForm());
      return;
    }
    if (!rows.length) { list.innerHTML = empty({ icon: "search-x", title: "Nadie coincide", text: t ? `No hay socios con “${esc(q)}” en este filtro.` : "No hay socios en este estado." }); return; }

    const planName = Object.fromEntries(cache.plans.map((p) => [p.id, p.nombre]));
    list.innerHTML = rows.slice(0, 300).map((m) => {
      const d = daysLeft(m);
      const when = m._st === "congelado" ? "Congelado" : !m.fechaVence ? "Sin plan" : d >= 0 ? `Vence ${fmtDate(m.fechaVence, { year: false })}` : `Venció ${fmtDate(m.fechaVence, { year: false })}`;
      return `<div class="list-row" data-id="${m.id}" role="button" tabindex="0">
        ${avatar(m)}
        <div class="grow"><div class="primary-text ellipsis">${esc(m.nombre)}</div><div class="secondary-text ellipsis">${esc(m.cedula)}<span class="hide-m"> · ${esc(m.telefono)}</span> · ${esc(planName[m.planId] || "—")}</div></div>
        <div class="end hide-m" style="min-width:110px"><span class="small">${when}</span>${+m.deudaUSD > 0 ? `<span class="xs" style="color:var(--warn)">debe ${usd(m.deudaUSD)}</span>` : ""}</div>
        ${statePill(m._st)}
      </div>`;
    }).join("");
  }

  function drawRequests() {
    const box = view.el.querySelector("[data-requests]");
    if (!requests.length) { box.innerHTML = ""; return; }
    box.innerHTML = `<section class="panel" style="margin-bottom:16px;border-color:var(--accent-line)">
      <div class="panel-head"><span class="badge">${requests.length}</span><h2 class="grow">Solicitudes de registro</h2><span class="muted small hide-m">Personas que se registraron con el link o QR del gimnasio</span></div>
      <div class="list" style="margin-top:8px">${requests.map((r) => `<div class="list-row" data-req="${r.id}">${avatar(r)}<div class="grow"><div class="primary-text">${esc(r.nombre)}</div><div class="secondary-text">${esc(r.cedula)} · ${esc(r.telefono)} · ${fmtDateTime(r.ts)}</div></div><button class="btn sm" data-req-open="${r.id}">Revisar</button></div>`).join("")}</div></section>`;
  }

  view.el.addEventListener("click", (e) => {
    const f = e.target.closest("[data-f]");
    if (f) { filter = f.dataset.f; onlyDebt = false; draw(); return; }
    if (e.target.closest("[data-debt]")) { onlyDebt = !onlyDebt; if (onlyDebt) filter = "todos"; draw(); return; }
    const row = e.target.closest("[data-id]");
    if (row) { history.replaceState(null, "", `#/socios/${row.dataset.id}`); openMemberDrawer(row.dataset.id, view); return; }
    const req = e.target.closest("[data-req]");
    if (req) { openRequest(requests.find((r) => r.id === req.dataset.req)); return; }
    if (e.target.closest("[data-import]")) { openImport(); return; }
    if (e.target.closest("[data-link]")) { openSignupLink(); return; }
  });
  view.el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-id]")) e.target.click(); });
  const qi = view.el.querySelector("[data-q]");
  qi.oninput = debounce(() => { q = qi.value; draw(); }, 120);
  // Atajo: "/" enfoca el buscador
  const key = (e) => { if (e.key === "/" && document.activeElement === document.body) { e.preventDefault(); qi.focus(); } };
  document.addEventListener("keydown", key);

  return () => { unsub?.(); unsubReq?.(); document.removeEventListener("keydown", key); };
}

// ---------------------------------------------------------------------
// Ficha del socio (panel lateral)
// ---------------------------------------------------------------------
export async function openMemberDrawer(id, view) {
  const m0 = await db.get(gp(`members/${id}`));
  if (!m0) { toast("Ese socio no existe.", "bad"); history.replaceState(null, "", "#/socios"); return; }
  let mem = m0;
  const plans = cache.plans.length ? cache.plans : await db.list(gp("plans"));
  const d = modal({ title: null, drawer: true, body: "", onClose: () => { if (location.hash.startsWith("#/socios/")) history.replaceState(null, "", "#/socios"); unsub?.(); } });
  d.body.style.padding = "0";
  let tab = "ficha";
  const unsub = db.watchDoc(gp(`members/${id}`), (m) => { if (m) { mem = m; draw(); } });

  async function draw() {
    const st = computeState(mem);
    const dl = daysLeft(mem);
    const plan = plans.find((p) => p.id === mem.planId);
    const tone = STATES[st].tone;
    d.body.innerHTML = `
      <div style="padding:18px 20px 16px;display:grid;gap:16px">
        <div class="row"><button class="btn ghost icon sm" data-close aria-label="Cerrar">${icon("arrow-left")}</button><span class="grow"></span>
          ${can.editMembers() ? `<button class="btn sm" data-edit>${icon("pencil", "i-sm")}Editar</button>` : ""}</div>
        <div class="profile-head">${avatar(mem, "xl")}<div class="grow"><h2 style="font-size:22px">${esc(mem.nombre)}</h2>
          <div class="muted small" style="margin-top:4px">${esc(mem.cedula)} · ${esc(mem.telefono)}</div><div style="margin-top:8px">${statePill(st)}</div></div></div>
        <div class="status-banner ${tone}">
          <div class="grow">
            <div class="big">${st === "congelado" ? "Congelado" : !mem.fechaVence ? "Sin plan" : dl >= 0 ? `${dl} ${dl === 1 ? "día" : "días"}` : `Vencido hace ${-dl} ${-dl === 1 ? "día" : "días"}`}</div>
            <div class="small" style="color:var(--ink-2)">${esc(plan?.nombre || "Sin plan")} · ${mem.fechaVence ? `vence ${fmtDate(mem.fechaVence)}` : ""}${+mem.deudaUSD > 0 ? ` · <b style="color:var(--warn)">debe ${usd(mem.deudaUSD)}</b>` : ""}</div>
          </div>
          ${can.charge() && st !== "pendiente" ? `<button class="btn primary" data-charge>${icon("wallet")}Cobrar</button>` : ""}
        </div>
      </div>
      <div class="tabs" role="tablist">${[["ficha", "Ficha"], ["pagos", "Pagos"], ["visitas", "Visitas"], ["qr", "QR y portal"]].filter(([k]) => k !== "pagos" || can.charge()).map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join("")}</div>
      <div data-tabbody style="padding:20px"></div>`;
    drawTab();
  }

  async function drawTab() {
    const tb = d.body.querySelector("[data-tabbody]");
    if (tab === "ficha") {
      const age = mem.nacimiento ? Math.floor(daysBetween(mem.nacimiento, today()) / 365.25) : null;
      tb.innerHTML = `<div class="stack">
        <dl class="kv">
          <div><dt>Correo</dt><dd>${esc(mem.correo || "—")}</dd></div>
          <div><dt>Nacimiento</dt><dd>${mem.nacimiento ? `${fmtDate(mem.nacimiento)} (${age} años)` : "—"}</dd></div>
          <div><dt>Objetivo</dt><dd>${esc(mem.objetivo || "—")}</dd></div>
          <div><dt>Inscrito desde</dt><dd>${fmtDate(mem.fechaInicio)}</dd></div>
          <div><dt>Última visita</dt><dd>${mem.ultimaVisita ? fmtDate(mem.ultimaVisita) : "Nunca"}</dd></div>
          <div><dt>Contacto de emergencia</dt><dd>${esc(mem.contactoEmergencia?.nombre || "—")}${mem.contactoEmergencia?.telefono ? `<br><span class="muted small">${esc(mem.contactoEmergencia.telefono)}</span>` : ""}</dd></div>
          <div class="span-2" style="grid-column:1/-1"><dt>Notas médicas</dt><dd>${esc(mem.notasMedicas || "Ninguna")}</dd></div>
        </dl>
        <hr class="divider">
        <div class="row wrap">
          <button class="btn" data-wa>${icon("message-circle")}WhatsApp</button>
          ${can.editMembers() ? (mem.estado === "congelado" ? `<button class="btn" data-unfreeze>${icon("sun")}Descongelar</button>` : `<button class="btn" data-freeze ${!mem.fechaVence || computeState(mem) === "vencido" ? "disabled" : ""}>${icon("snowflake")}Congelar</button>`) : ""}
          ${can.deleteMembers() ? `<button class="btn danger" data-delete>${icon("trash-2")}Eliminar</button>` : ""}
        </div>
        ${mem.estado === "congelado" ? `<p class="small muted">Congelado desde el ${fmtDate(mem.congeladoDesde)}. Al descongelar se suman los días congelados a su vencimiento.</p>` : ""}
      </div>`;
    } else if (tab === "pagos") {
      tb.innerHTML = skeletonRows(3);
      const pays = (await db.list(gp("payments"), { where: [["memberId", "==", mem.id]] })).sort((a, b) => b.ts - a.ts);
      tb.innerHTML = pays.length ? `<div class="list panel">${pays.map((p) => `<div class="list-row" data-pay="${p.id}"><span class="avatar">${icon(METHODS[p.metodo]?.icon || "wallet")}</span><div class="grow"><div class="primary-text">${usd(p.montoUSD)} · ${METHODS[p.metodo]?.label || ""}</div><div class="secondary-text">${fmtDateTime(p.ts)}${p.referencia ? ` · Ref. ${esc(p.referencia)}` : ""}</div></div>${payPill(p.estado)}</div>`).join("")}</div>`
        : empty({ icon: "wallet", title: "Sin pagos registrados", text: "Los pagos de este socio aparecerán aquí." });
    } else if (tab === "visitas") {
      tb.innerHTML = skeletonRows(3);
      const cis = (await db.list(gp("checkins"), { where: [["memberId", "==", mem.id]] })).sort((a, b) => b.ts - a.ts).slice(0, 40);
      tb.innerHTML = cis.length ? `<p class="small muted" style="margin-bottom:12px">${cis.filter((c) => c.fecha >= addDays(today(), -30) && c.resultado === "permitido").length} visitas en los últimos 30 días</p><div class="list panel">${cis.map((c) => `<div class="list-row" style="cursor:default"><span class="pill ${c.tono || (c.resultado === "permitido" ? "ok" : "bad")}">${icon(c.resultado === "permitido" ? "circle-check" : "circle-x")}${c.resultado === "permitido" ? "Entró" : "Negado"}</span><div class="grow"><div class="primary-text">${fmtDateTime(c.ts)}</div><div class="secondary-text">${esc(c.motivo || "")}</div></div></div>`).join("")}</div>`
        : empty({ icon: "door-open", title: "Aún no ha venido", text: "Las entradas con QR o cédula aparecerán aquí." });
    } else if (tab === "qr") {
      const payload = qrPayload(session.gymId, mem.id, mem.qrToken);
      tb.innerHTML = `<div class="stack">
        <div class="qr-card" style="max-width:320px;margin:0 auto"><div class="qr" style="width:220px">${await qrSvg(payload)}</div><div class="who">${esc(mem.nombre)}</div><div class="ced">${esc(mem.cedula)}</div></div>
        <p class="small muted" style="text-align:center">El QR no contiene la cédula: usa un código secreto. Si el socio lo compartió, genera uno nuevo y el anterior deja de funcionar.</p>
        <div class="row wrap" style="justify-content:center">
          <button class="btn" data-dl-qr>${icon("download")}Descargar QR</button>
          ${can.editMembers() ? `<button class="btn" data-rotate>${icon("refresh-cw")}Generar QR nuevo</button>` : ""}
        </div>
        <hr class="divider">
        <div><h3>Portal del socio</h3><p class="small muted" style="margin-top:4px">${mem.uid ? `Ya activó su portal con ${esc(mem.correo || "su correo")}.` : "Envíale un link para que cree su contraseña y vea su QR, su plan y reporte pagos desde el celular."}</p></div>
        ${can.editMembers() && !mem.uid ? `<button class="btn primary" data-invite>${icon("send")}Enviar invitación por WhatsApp</button>` : ""}
      </div>`;
    }
  }

  d.body.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-tab]");
    if (t) { tab = t.dataset.tab; d.body.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b === t)); drawTab(); return; }
    if (e.target.closest("[data-charge]")) return openChargeDialog({ member: mem });
    if (e.target.closest("[data-edit]")) return openMemberForm(mem);
    const pay = e.target.closest("[data-pay]"); if (pay) return openPaymentDetail(pay.dataset.pay);
    if (e.target.closest("[data-wa]")) return sendWhatsApp({ telefono: mem.telefono, mensaje: `Hola ${mem.nombre.split(" ")[0]}, te escribimos de ${session.gym?.nombre}. ` });
    if (e.target.closest("[data-freeze]")) return freeze(mem);
    if (e.target.closest("[data-unfreeze]")) return unfreeze(mem);
    if (e.target.closest("[data-delete]")) {
      const ok = await confirmDialog({ title: "Eliminar socio", text: `Se elimina la ficha de <b>${esc(mem.nombre)}</b>. Sus pagos se conservan para los reportes. Esta acción no se puede deshacer.`, ok: "Eliminar", danger: true });
      if (!ok) return;
      try {
        await db.batch([{ op: "delete", path: gp(`members/${mem.id}`) }, auditOp("borrar_socio", { entidad: "members", entidadId: mem.id, antes: { nombre: mem.nombre, cedula: mem.cedula, fechaVence: mem.fechaVence } })]);
        d.close(); toast("Socio eliminado.", "info");
      } catch (ex) { toast(friendlyError(ex), "bad"); }
      return;
    }
    if (e.target.closest("[data-rotate]")) {
      const ok = await confirmDialog({ title: "Generar QR nuevo", text: "El QR anterior dejará de funcionar en la puerta. El socio verá el nuevo en su portal.", ok: "Generar nuevo" });
      if (ok) { await db.batch([{ op: "update", path: gp(`members/${mem.id}`), data: { qrToken: randomToken() } }, auditOp("rotar_qr", { entidad: "members", entidadId: mem.id })]); toast("QR nuevo generado."); }
      return;
    }
    if (e.target.closest("[data-dl-qr]")) {
      const svg = await qrSvg(qrPayload(session.gymId, mem.id, mem.qrToken), 12);
      const a = document.createElement("a");
      a.href = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      a.download = `QR-${mem.nombre.replace(/\s+/g, "-")}.svg`; a.click();
      return;
    }
    if (e.target.closest("[data-invite]")) return invite(mem);
  });
}

async function freeze(mem) {
  const ok = await confirmDialog({ title: "Congelar membresía", text: `Mientras esté congelado, ${esc(mem.nombre.split(" ")[0])} no podrá entrar. Al descongelar, los días que pasaron se suman a su vencimiento.`, ok: "Congelar" });
  if (!ok) return;
  await db.batch([
    { op: "update", path: gp(`members/${mem.id}`), data: { estado: "congelado", congeladoDesde: today() } },
    auditOp("congelar", { entidad: "members", entidadId: mem.id, antes: { estado: mem.estado, fechaVence: mem.fechaVence } }),
  ]);
  toast("Membresía congelada.", "info");
}
async function unfreeze(mem) {
  const dias = Math.max(0, daysBetween(mem.congeladoDesde || today(), today()));
  const nueva = mem.fechaVence ? addDays(mem.fechaVence, dias) : null;
  const ok = await confirmDialog({ title: "Descongelar membresía", text: `Estuvo congelado ${dias} ${dias === 1 ? "día" : "días"}. Su nuevo vencimiento será el <b>${fmtDate(nueva)}</b>.`, ok: "Descongelar" });
  if (!ok) return;
  await db.batch([
    { op: "update", path: gp(`members/${mem.id}`), data: { estado: "activo", congeladoDesde: null, fechaVence: nueva } },
    auditOp("descongelar", { entidad: "members", entidadId: mem.id, antes: { fechaVence: mem.fechaVence }, despues: { fechaVence: nueva, diasCongelado: dias } }),
  ]);
  toast(`Listo. Vence el ${fmtDate(nueva)}.`);
}

/** Invitación al portal: link de un solo uso para crear su cuenta */
async function invite(mem) {
  const token = randomToken(16);
  await db.set(gp(`memberInvites/${token}`), { memberId: mem.id, memberNombre: mem.nombre, correo: mem.correo || "", creadoPor: session.user.uid, ts: Date.now(), usado: false, expira: addDays(today(), 14) });
  const link = `${location.origin}${location.pathname}#/activar/${session.gymId}/${mem.id}/${token}`;
  const msg = fillTemplate(session.gym?.configAlertas?.textos?.bienvenida || DEFAULT_ALERT_TEXTS.bienvenida, { nombre: mem.nombre.split(" ")[0], gym: session.gym?.nombre, fecha: fmtDate(mem.fechaVence), link });
  sendWhatsApp({ telefono: mem.telefono, mensaje: msg });
  toast("Invitación lista. Válida por 14 días.");
}

// ---------------------------------------------------------------------
// Formulario de socio (alta y edición)
// ---------------------------------------------------------------------
export async function openMemberForm(mem = null, { fromRequest = null } = {}) {
  const plans = (cache.plans.length ? cache.plans : await db.list(gp("plans"))).filter((p) => p.activo !== false || p.id === mem?.planId);
  const src = mem || fromRequest || {};
  let foto = src.fotoURL || null;
  const isNew = !mem;
  const m = modal({
    title: isNew ? (fromRequest ? "Aprobar registro" : "Nuevo socio") : "Editar socio", size: "wide",
    body: `<form class="stack" novalidate>
      <div class="row" style="gap:16px"><label class="drop" style="width:96px;height:96px;min-height:0;border-radius:50%;padding:0" title="Foto">${foto ? `<img src="${esc(foto)}" style="width:100%;height:100%;object-fit:cover;max-height:none;border-radius:50%" alt="">` : icon("camera", "i-lg")}<input type="file" accept="image/*" capture="user" data-photo></label>
        <div class="grow small muted">Foto para reconocerlo en la puerta. Puedes tomarla con la cámara del celular.</div></div>
      <div class="grid-2">
        <div class="field span-2"><label for="mf-nombre">Nombre y apellido</label><input id="mf-nombre" class="input" autocomplete="off" value="${esc(src.nombre || "")}" required></div>
        <div class="field"><label for="mf-ced">Cédula</label><input id="mf-ced" class="input" placeholder="V-12345678" value="${esc(src.cedula || "")}" required></div>
        <div class="field"><label for="mf-tel">Teléfono (WhatsApp)</label><input id="mf-tel" class="input" inputmode="tel" placeholder="0414-1234567" value="${esc(src.telefono || "")}" required></div>
        <div class="field"><label for="mf-mail">Correo <span class="muted">(opcional)</span></label><input id="mf-mail" class="input" type="email" value="${esc(src.correo || "")}"></div>
        <div class="field"><label for="mf-nac">Fecha de nacimiento</label><input id="mf-nac" class="input" type="date" value="${esc(src.nacimiento || "")}" max="${today()}"></div>
      </div>
      ${isNew ? `<p class="section-title">Plan</p>
      <div class="grid-2">
        <div class="field"><label for="mf-plan">Plan</label><select id="mf-plan" class="select">${plans.map((p) => `<option value="${p.id}" ${p.id === src.planId ? "selected" : ""}>${esc(p.nombre)} · ${usd(p.precioUSD)}</option>`).join("")}</select></div>
        <div class="field"><label for="mf-ini">Fecha de inicio</label><input id="mf-ini" class="input" type="date" value="${today()}"></div>
        <label class="check span-2"><input type="checkbox" data-charge-now checked> Registrar el pago ahora (si no, queda pendiente hasta que pague)</label>
      </div>` : `<div class="grid-2"><div class="field"><label for="mf-plan">Plan</label><select id="mf-plan" class="select">${plans.map((p) => `<option value="${p.id}" ${p.id === src.planId ? "selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select></div>
        ${can.editPlans() ? `<div class="field"><label for="mf-vence">Vence <span class="muted">(solo dueño)</span></label><input id="mf-vence" class="input" type="date" value="${esc(src.fechaVence || "")}"></div>` : ""}</div>`}
      <p class="section-title">Salud y contacto</p>
      <div class="grid-2">
        <div class="field"><label for="mf-obj">Objetivo</label><select id="mf-obj" class="select">${["", "Bajar de peso", "Ganar masa muscular", "Salud y bienestar", "Preparación física", "Tonificar", "Rehabilitación"].map((o) => `<option ${o === src.objetivo ? "selected" : ""} value="${o}">${o || "Sin especificar"}</option>`).join("")}</select></div>
        <div class="field"><label for="mf-en">Contacto de emergencia</label><input id="mf-en" class="input" placeholder="Nombre" value="${esc(src.contactoEmergencia?.nombre || "")}"></div>
        <div class="field"><label for="mf-et">Teléfono de emergencia</label><input id="mf-et" class="input" inputmode="tel" value="${esc(src.contactoEmergencia?.telefono || "")}"></div>
        <div class="field"><label for="mf-med">Notas médicas</label><input id="mf-med" class="input" placeholder="Lesiones, condiciones, alergias" value="${esc(src.notasMedicas || "")}"></div>
      </div>
    </form>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary lg" data-save>${icon("check")}${isNew ? "Registrar socio" : "Guardar cambios"}</button>`,
  });
  const f = m.el.querySelector("form");
  f.querySelector("[data-photo]").onchange = async (e) => {
    try { foto = await compressImage(e.target.files[0], { maxSide: 360, square: true, quality: 0.8 }); e.target.closest(".drop").firstChild.replaceWith(Object.assign(document.createElement("img"), { src: foto, style: "width:100%;height:100%;object-fit:cover;max-height:none;border-radius:50%" })); }
    catch (ex) { toast(ex.message, "bad"); }
  };
  const val = (id) => f.querySelector(id)?.value.trim();
  const bad = (id, msg) => { const el = f.querySelector(id); el.setAttribute("aria-invalid", "true"); el.focus(); toast(msg, "warn"); return false; };

  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    f.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    const nombre = val("#mf-nombre").replace(/\s+/g, " ");
    if (nombre.split(" ").length < 2) return bad("#mf-nombre", "Escribe nombre y apellido.");
    const cedula = normCedula(val("#mf-ced"));
    if (!cedula) return bad("#mf-ced", "La cédula debe tener entre 5 y 9 números (ej. V-12345678).");
    const telefono = normTelefono(val("#mf-tel"));
    if (!telefono) return bad("#mf-tel", "Teléfono venezolano no válido (ej. 0414-1234567).");
    const correo = val("#mf-mail");
    if (correo && !isEmail(correo)) return bad("#mf-mail", "El correo no es válido.");
    const et = val("#mf-et");
    if (et && !normTelefono(et)) return bad("#mf-et", "El teléfono de emergencia no es válido.");

    // Cédula única dentro del gimnasio
    const dup = (await db.list(gp("members"), { where: [["cedula", "==", cedula]] })).find((x) => x.id !== mem?.id);
    if (dup) return bad("#mf-ced", `Ya existe un socio con esa cédula: ${dup.nombre}.`);

    const data = {
      nombre, nombreLower: nombre.toLowerCase(), cedula, telefono, correo: correo || "", nacimiento: val("#mf-nac") || null,
      fotoURL: foto, objetivo: val("#mf-obj"), notasMedicas: val("#mf-med"),
      contactoEmergencia: { nombre: val("#mf-en"), telefono: et ? normTelefono(et) : "" },
      planId: val("#mf-plan"),
    };
    try {
      if (isNew) {
        const id = db.newId(gp("members"));
        if (foto && foto.startsWith("data:")) data.fotoURL = await db.uploadImage(`gyms/${session.gymId}/fotos/${id}.jpg`, foto);
        const chargeNow = f.querySelector("[data-charge-now]")?.checked;
        const ini = val("#mf-ini") || today();
        Object.assign(data, {
          fechaInicio: ini, fechaVence: null, estado: "activo", deudaUSD: 0, qrToken: randomToken(),
          ultimaVisita: null, creadoPor: session.user.uid, creadoEn: Date.now(), uid: fromRequest?.uid || null,
        });
        const ops = [{ op: "set", path: gp(`members/${id}`), data }, auditOp("crear_socio", { entidad: "members", entidadId: id, despues: { nombre, cedula } })];
        if (fromRequest) {
          ops.push({ op: "update", path: gp(`signupRequests/${fromRequest.id}`), data: { estado: "aprobado", memberId: id, aprobadoPor: session.user.uid, aprobadoTs: Date.now() } });
          if (fromRequest.uid) ops.push({ op: "set", path: `userIndex/${fromRequest.uid}`, data: { gymId: session.gymId, role: "member", memberId: id, nombre, email: fromRequest.correo || "" } });
        }
        await db.batch(ops);
        m.close();
        toast(`${nombre.split(" ")[0]} quedó registrado(a).`);
        if (chargeNow) openChargeDialog({ member: { id, ...data } });
      } else {
        if (foto && foto.startsWith("data:") && foto !== mem.fotoURL) data.fotoURL = await db.uploadImage(`gyms/${session.gymId}/fotos/${mem.id}.jpg`, foto);
        const venc = val("#mf-vence");
        if (venc !== undefined && venc !== null && can.editPlans() && venc !== (mem.fechaVence || "")) data.fechaVence = venc || null;
        const antes = Object.fromEntries(Object.keys(data).filter((k) => k !== "fotoURL").map((k) => [k, mem[k] ?? null]));
        await db.batch([{ op: "update", path: gp(`members/${mem.id}`), data }, auditOp("editar_socio", { entidad: "members", entidadId: mem.id, antes, despues: { ...data, fotoURL: undefined } })]);
        m.close();
        toast("Cambios guardados.");
      }
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

// ---------------------------------------------------------------------
// Solicitudes de auto-registro
// ---------------------------------------------------------------------
function openRequest(r) {
  const m = modal({
    title: "Solicitud de registro",
    body: `<div class="stack">
      <div class="row">${avatar(r, "lg")}<div><div style="font-weight:700;font-size:17px">${esc(r.nombre)}</div><div class="small muted">${esc(r.cedula)} · ${esc(r.telefono)}</div></div></div>
      <dl class="kv"><div><dt>Correo</dt><dd>${esc(r.correo || "—")}</dd></div><div><dt>Nacimiento</dt><dd>${fmtDate(r.nacimiento)}</dd></div>
      <div><dt>Objetivo</dt><dd>${esc(r.objetivo || "—")}</dd></div><div><dt>Emergencia</dt><dd>${esc(r.contactoEmergencia?.nombre || "—")} ${esc(r.contactoEmergencia?.telefono || "")}</dd></div>
      <div style="grid-column:1/-1"><dt>Notas médicas</dt><dd>${esc(r.notasMedicas || "Ninguna")}</dd></div>
      <div style="grid-column:1/-1"><dt>Reglamento</dt><dd>${r.aceptoReglamento ? `${icon("circle-check", "i-sm")} Aceptado el ${fmtDateTime(r.ts)}` : "No aceptado"}</dd></div></dl>
    </div>`,
    foot: `<button class="btn danger" data-no>${icon("x")}Rechazar</button><span class="grow"></span><button class="btn primary" data-yes>${icon("check")}Revisar y aprobar</button>`,
  });
  m.el.querySelector("[data-yes]").onclick = () => { m.close(); openMemberForm(null, { fromRequest: r }); };
  m.el.querySelector("[data-no]").onclick = async () => {
    const motivo = await confirmDialog({ title: "Rechazar solicitud", text: "La persona no podrá entrar a su portal.", ok: "Rechazar", danger: true, input: { label: "Motivo (opcional)" } });
    if (motivo === false) return;
    await db.update(gp(`signupRequests/${r.id}`), { estado: "rechazado", motivo: motivo === true ? "" : motivo, aprobadoPor: session.user.uid });
    m.close(); toast("Solicitud rechazada.", "info");
  };
}

/** Link y QR de auto-registro para imprimir en recepción */
async function openSignupLink() {
  const link = `${location.origin}${location.pathname}#/registro/${session.gymId}`;
  const m = modal({
    title: "Link de auto-registro", size: "narrow",
    body: `<div class="stack" style="justify-items:center;text-align:center">
      <div class="qr-card"><div class="qr" style="width:220px">${await qrSvg(link)}</div><div class="who" style="font-size:16px">Regístrate en ${esc(session.gym?.nombre)}</div></div>
      <p class="small muted">Las personas escanean el QR o abren el link, llenan su ficha y aceptan el reglamento. Tú las apruebas en Socios.</p>
      <input class="input mono" readonly value="${esc(link)}" onclick="this.select()">
    </div>`,
    foot: `<button class="btn" data-copy>${icon("copy")}Copiar link</button><button class="btn primary" data-print>${icon("printer")}Imprimir afiche</button>`,
  });
  m.el.querySelector("[data-copy]").onclick = () => { navigator.clipboard?.writeText(link); toast("Link copiado."); };
  m.el.querySelector("[data-print]").onclick = async () => {
    const w = window.open("", "_blank");
    w.document.write(`<html><head><title>Registro</title><style>body{font-family:Inter,system-ui,sans-serif;text-align:center;padding:60px}h1{font-size:44px;margin:0 0 10px}p{font-size:20px;color:#444}svg{width:420px;height:420px;margin:30px auto}</style></head><body><h1>${esc(session.gym?.nombre)}</h1><p>Escanea para registrarte como socio</p>${await qrSvg(link, 10)}<p style="font-size:14px">${esc(link)}</p><script>setTimeout(()=>print(),300)<\/script></body></html>`);
    w.document.close();
  };
}

// ---------------------------------------------------------------------
// Importar socios desde Excel
// ---------------------------------------------------------------------
async function openImport() {
  const plans = cache.plans;
  const m = modal({
    title: "Importar socios desde Excel", size: "wide",
    body: `<div class="stack">
      <p class="muted small">Sube un archivo .xlsx o .csv con columnas: <b>nombre, cedula, telefono</b> y opcionalmente <b>correo, plan, vence</b> (fecha AAAA-MM-DD o DD/MM/AAAA). La primera fila debe tener los títulos.</p>
      <label class="drop">${icon("file-spreadsheet", "i-lg")}<span>Toca para elegir el archivo</span><input type="file" accept=".xlsx,.xls,.csv" data-file></label>
      <div data-preview></div>
    </div>`,
    foot: `<button class="btn" data-template>${icon("download")}Descargar plantilla</button><span class="grow"></span><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-go disabled>Importar</button>`,
  });
  let rows = [];
  await loadScript("vendor/xlsx.full.min.js");
  m.el.querySelector("[data-template]").onclick = () => {
    const ws = XLSX.utils.aoa_to_sheet([["nombre", "cedula", "telefono", "correo", "plan", "vence"], ["María González", "V-18456789", "0414-1234567", "maria@correo.com", plans[0]?.nombre || "Mensual", today()]]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Socios"); XLSX.writeFile(wb, "plantilla-socios.xlsx");
  };
  m.el.querySelector("[data-file]").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    const existing = new Set(cache.members.map((x) => x.cedula));
    const key = (o, ...names) => { const k = Object.keys(o).find((k) => names.includes(norm(k).replace(/[^a-z]/g, ""))); return k ? o[k] : ""; };
    rows = raw.map((o) => {
      const nombre = String(key(o, "nombre", "nombres", "nombreyapellido", "socio")).trim();
      const cedula = normCedula(key(o, "cedula", "ci", "documento"));
      const telefono = normTelefono(key(o, "telefono", "tlf", "celular", "whatsapp"));
      const correo = String(key(o, "correo", "email", "mail")).trim();
      const planTxt = norm(key(o, "plan"));
      const plan = plans.find((p) => norm(p.nombre) === planTxt || p.id === planTxt) || plans.find((p) => planTxt && norm(p.nombre).includes(planTxt)) || plans[0];
      let vence = key(o, "vence", "vencimiento", "fechavence");
      if (vence instanceof Date) vence = vence.toISOString().slice(0, 10);
      else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(vence))) { const [dd, mm, yy] = String(vence).split("/"); vence = `${yy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`; }
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(vence))) vence = null;
      const err = !nombre ? "Falta el nombre" : !cedula ? "Cédula inválida" : existing.has(cedula) ? "Ya existe" : !telefono ? "Teléfono inválido" : correo && !isEmail(correo) ? "Correo inválido" : "";
      return { nombre, cedula, telefono, correo, planId: plan?.id, planNombre: plan?.nombre, fechaVence: vence, err };
    });
    const ok = rows.filter((r) => !r.err).length;
    m.el.querySelector("[data-preview]").innerHTML = `<p class="small"><b>${ok}</b> listos para importar · <span style="color:var(--warn)">${rows.length - ok} con problemas</span> (se omiten)</p>
      <div class="table-wrap panel" style="max-height:320px;overflow:auto;margin-top:10px"><table class="table"><thead><tr><th>Nombre</th><th>Cédula</th><th>Teléfono</th><th>Plan</th><th>Vence</th><th></th></tr></thead>
      <tbody>${rows.slice(0, 200).map((r) => `<tr><td>${esc(r.nombre)}</td><td>${esc(r.cedula || "—")}</td><td>${esc(r.telefono || "—")}</td><td>${esc(r.planNombre || "")}</td><td>${fmtDate(r.fechaVence)}</td><td>${r.err ? `<span class="pill bad">${esc(r.err)}</span>` : `<span class="pill ok">${icon("check")}OK</span>`}</td></tr>`).join("")}</tbody></table></div>`;
    m.el.querySelector("[data-go]").disabled = !ok;
  };
  m.el.querySelector("[data-go]").onclick = (e) => busy(e.currentTarget, async () => {
    const good = rows.filter((r) => !r.err);
    const ops = good.map((r) => ({ op: "set", path: gp(`members/${db.newId(gp("members"))}`), data: {
      nombre: r.nombre, nombreLower: r.nombre.toLowerCase(), cedula: r.cedula, telefono: r.telefono, correo: r.correo, planId: r.planId,
      fechaInicio: r.fechaVence ? addDays(r.fechaVence, -30) : today(), fechaVence: r.fechaVence, estado: "activo", deudaUSD: 0, qrToken: randomToken(),
      fotoURL: null, nacimiento: null, objetivo: "", notasMedicas: "", contactoEmergencia: { nombre: "", telefono: "" }, ultimaVisita: null,
      creadoPor: session.user.uid, creadoEn: Date.now(), importado: true,
    } }));
    ops.push(auditOp("importar_socios", { entidad: "members", entidadId: "excel", despues: { cantidad: good.length } }));
    try { await db.batch(ops); m.close(); toast(`${good.length} socios importados.`); }
    catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

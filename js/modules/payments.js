// =====================================================================
// Cobros: registrar pago (USD/Bs con tasa BCV), aprobar o rechazar
// comprobantes, anular (solo dueño), recibo digital y tasa del día.
// =====================================================================
import { db } from "../core/backend.js";
import { session, can, gp, getRate, saveRate, auditOp } from "../core/session.js";
import { icon, avatar, statePill, payPill, modal, toast, confirmDialog, busy, empty, errorBox, skeletonRows, compressImage, viewImage, friendlyError } from "../core/ui.js";
import { today, fmtDate, fmtDateTime, usd, bs, round2, parseAmount, esc, norm, debounce, loadScript, ago, fillTemplate, addDays } from "../core/util.js";
import { METHODS, PAY_STATES, computeState, renewalDates, debtFrom, DEFAULT_ALERT_TEXTS } from "../core/domain.js";
import { sendWhatsApp } from "../core/whatsapp.js";

const NEEDS_REF = ["pago_movil", "transferencia", "zelle", "binance", "punto"];

// ---------------------------------------------------------------------
// Página de cobros
// ---------------------------------------------------------------------
export async function render(view, params, query) {
  view.setTitle("Cobros");
  view.setActions(`<button class="btn primary" data-new>${icon("plus")}<span class="hide-m">Registrar pago</span></button>`);
  document.querySelector(".topbar [data-new]").onclick = () => openChargeDialog({ onDone: () => load() });

  let tab = query.get("tab") || "pendientes";
  let unsub = null;
  let filterMethod = "";
  let search = "";

  view.el.innerHTML = `
    <div class="page-head"><div><h1>Cobros</h1><p>Pagos registrados en recepción y comprobantes que envían los socios.</p></div>
      <button class="btn" data-rate>${icon("landmark")}<span data-rate-txt>Tasa BCV</span></button></div>
    <div class="panel">
      <div class="tabs" role="tablist">
        <button role="tab" data-tab="pendientes">Por aprobar <span class="badge" data-badge="pendientes" hidden>0</span></button>
        <button role="tab" data-tab="historial">Historial</button>
      </div>
      <div data-body>${skeletonRows(5)}</div>
    </div>`;

  const rateBtn = view.el.querySelector("[data-rate]");
  const showRate = async () => {
    const r = await getRate().catch(() => null);
    view.el.querySelector("[data-rate-txt]").innerHTML = r ? `Tasa BCV <b class="tnum">${bs(r.tasa)}</b>${r.esHoy ? "" : ` <span class="pill warn" style="height:22px">${icon("triangle-alert")}vieja</span>`}` : "Registrar tasa BCV";
  };
  showRate();
  rateBtn.onclick = () => openRateDialog(showRate);

  const body = view.el.querySelector("[data-body]");
  const setTab = (t) => {
    tab = t;
    view.el.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
    load();
  };
  view.el.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

  function load() {
    unsub?.();
    body.innerHTML = skeletonRows(5);
    if (tab === "pendientes") {
      unsub = db.watch(gp("payments"), { where: [["estado", "==", "pendiente"]] }, (rows) => {
        rows.sort((a, b) => a.ts - b.ts);
        view.refreshBadges();
        body.innerHTML = rows.length
          ? `<div class="list">${rows.map(rowHtml).join("")}</div>`
          : empty({ icon: "inbox", title: "No hay comprobantes por aprobar", text: "Cuando un socio reporte un pago desde su portal, aparecerá aquí para que lo revises." });
      });
    } else {
      unsub = db.watch(gp("payments"), { where: [["fecha", ">=", addDays(today(), -45)]] }, (rows) => {
        const q = norm(search);
        rows = rows.filter((p) => p.estado !== "pendiente")
          .filter((p) => !filterMethod || p.metodo === filterMethod)
          .filter((p) => !q || norm(`${p.memberNombre} ${p.referencia}`).includes(q))
          .sort((a, b) => b.ts - a.ts);
        const totalUSD = rows.filter((p) => p.estado === "aprobado").reduce((s, p) => s + (+p.montoUSD || 0), 0);
        body.innerHTML = `
          <div style="padding:16px 20px 4px">
            <div class="toolbar" style="margin-bottom:10px">
              <div class="input-group">${icon("search")}<input class="input" data-search placeholder="Buscar por socio o referencia" value="${esc(search)}"></div>
            </div>
            <div class="filters" style="margin-bottom:6px">
              <button class="chip" data-m="" aria-pressed="${!filterMethod}">Todos</button>
              ${Object.entries(METHODS).map(([k, m]) => `<button class="chip" data-m="${k}" aria-pressed="${filterMethod === k}">${icon(m.icon, "i-sm")}${m.label}</button>`).join("")}
            </div>
            ${can.seeMoney() ? `<p class="small muted" style="padding:6px 0 4px">Últimos 45 días · <b style="color:var(--ink)" class="tnum">${usd(totalUSD)}</b> aprobados</p>` : ""}
          </div>
          ${rows.length ? `<div class="list">${rows.map(rowHtml).join("")}</div>` : empty({ icon: "search-x", title: "Sin pagos con ese filtro", text: "Prueba con otro método o borra la búsqueda." })}`;
        const s = body.querySelector("[data-search]");
        s.oninput = debounce(() => { search = s.value; load(); const n = body.querySelector("[data-search]"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250);
        body.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { filterMethod = b.dataset.m; load(); }));
      });
    }
  }

  body.addEventListener("click", (e) => {
    const r = e.target.closest("[data-pay]");
    if (r) openPaymentDetail(r.dataset.pay);
  });

  setTab(tab);
  if (query.get("nuevo")) openChargeDialog({ onDone: () => load() });
  return () => unsub?.();
}

function rowHtml(p) {
  const m = METHODS[p.metodo] || { label: p.metodo, icon: "wallet" };
  return `<div class="list-row" data-pay="${p.id}" role="button" tabindex="0">
    <span class="avatar" style="color:var(--ink-2)">${icon(m.icon)}</span>
    <div class="grow"><div class="primary-text ellipsis">${esc(p.memberNombre || "Socio")}</div>
      <div class="secondary-text ellipsis">${m.label}${p.referencia ? ` · Ref. ${esc(p.referencia)}` : ""} · ${p.estado === "pendiente" ? ago(p.ts) : fmtDateTime(p.ts)}</div></div>
    <div class="end"><span class="tnum" style="font-weight:700">${usd(p.montoUSD)}</span>${payPill(p.estado)}</div>
  </div>`;
}

// ---------------------------------------------------------------------
// Tasa BCV del día
// ---------------------------------------------------------------------
export async function openRateDialog(onSaved) {
  const r = await getRate(true).catch(() => null);
  const m = modal({
    title: "Tasa BCV del día", size: "narrow",
    body: `<div class="stack">
      <p class="muted small">${r ? `Última tasa registrada: <b style="color:var(--ink)">${bs(r.tasa)}</b> del ${fmtDate(r.fecha)}.` : "Todavía no hay una tasa registrada."} Consulta la tasa oficial en <a href="https://www.bcv.org.ve" target="_blank" rel="noopener">bcv.org.ve</a>.</p>
      <div class="field"><label for="rt-v">Bolívares por 1 dólar (hoy)</label>
        <div class="input-group">${icon("landmark")}<input id="rt-v" class="input lg tnum" inputmode="decimal" placeholder="Ej. 52,35" value="${r?.esHoy ? String(r.tasa).replace(".", ",") : ""}"><span class="suffix">Bs/$</span></div></div>
    </div>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-save>Guardar tasa</button>`,
  });
  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    const inp = m.el.querySelector("#rt-v");
    const v = parseAmount(inp.value);
    if (!(v > 0 && v < 1e7)) { inp.setAttribute("aria-invalid", "true"); return toast("Escribe una tasa válida, por ejemplo 52,35", "warn"); }
    try { await saveRate(v); toast(`Tasa del día guardada: ${bs(v)}`); m.close(); onSaved?.(); }
    catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

// ---------------------------------------------------------------------
// Registrar un pago en recepción
// ---------------------------------------------------------------------
export async function openChargeDialog({ member = null, onDone } = {}) {
  const [plans, rate, members] = await Promise.all([
    db.list(gp("plans")),
    getRate(),
    member ? Promise.resolve(null) : db.list(gp("members")),
  ]);
  const activePlans = plans.filter((p) => p.activo !== false).sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const st = { member, tipo: "renovacion", planId: member?.planId || activePlans[0]?.id, metodo: "pago_movil", montoUSD: null, tasa: rate?.tasa || 0, montoBs: null, referencia: "", comprobante: null };

  const m = modal({
    title: "Registrar pago", size: "wide",
    body: `<form class="stack" novalidate data-form></form>`,
    foot: `<div class="grow small muted" data-summary></div><button class="btn ghost" data-close>Cancelar</button><button class="btn primary lg" data-save>${icon("check")}Registrar pago</button>`,
  });
  const form = m.el.querySelector("[data-form]");

  const draw = () => {
    const mem = st.member;
    const plan = activePlans.find((p) => p.id === st.planId);
    const deuda = +mem?.deudaUSD || 0;
    if (st.montoUSD === null) st.montoUSD = st.tipo === "abono" ? deuda : plan?.precioUSD ?? 0;
    if (st.montoBs === null) st.montoBs = round2(st.montoUSD * st.tasa);
    form.innerHTML = `
      ${mem ? `
        <div class="status-banner">${avatar(mem, "lg")}<div class="grow"><div style="font-weight:700;font-size:16px">${esc(mem.nombre)}</div>
          <div class="small muted">${esc(mem.cedula)} · vence ${fmtDate(mem.fechaVence)}${deuda ? ` · <span style="color:var(--warn)">debe ${usd(deuda)}</span>` : ""}</div></div>
          ${statePill(computeState(mem))}${member ? "" : `<button type="button" class="btn ghost sm" data-change>Cambiar</button>`}</div>`
      : `<div class="field"><label for="ch-q">Socio</label>
          <div class="input-group">${icon("search")}<input id="ch-q" class="input lg" placeholder="Nombre, cédula o teléfono" autocomplete="off" autofocus></div>
          <div class="list panel" data-results style="max-height:280px;overflow:auto" hidden></div></div>`}
      ${mem ? `
      <div class="grid-2">
        <div class="field"><span class="label">Tipo de pago</span>
          <div class="seg"><button type="button" data-tipo="renovacion" aria-pressed="${st.tipo === "renovacion"}">${icon("repeat", "i-sm")}Renovación</button>
          <button type="button" data-tipo="abono" aria-pressed="${st.tipo === "abono"}" ${deuda ? "" : "disabled title='No tiene deuda'"}>${icon("hand-coins", "i-sm")}Abono a deuda</button></div></div>
        ${st.tipo === "renovacion" ? `<div class="field"><label for="ch-plan">Plan</label><select id="ch-plan" class="select">${activePlans.map((p) => `<option value="${p.id}" ${p.id === st.planId ? "selected" : ""}>${esc(p.nombre)} · ${usd(p.precioUSD)}</option>`).join("")}</select></div>` : `<div></div>`}
      </div>
      <div class="field"><span class="label">Método</span>
        <div class="method-grid">${Object.entries(METHODS).map(([k, x]) => `<button type="button" data-met="${k}" aria-pressed="${st.metodo === k}">${icon(x.icon)}${x.label}</button>`).join("")}</div></div>
      <div class="grid-3">
        <div class="field"><label for="ch-usd">Monto en dólares</label><div class="input-group">${icon("dollar-sign")}<input id="ch-usd" class="input lg tnum" inputmode="decimal" value="${fmtIn(st.montoUSD)}"></div></div>
        <div class="field"><label for="ch-rate">Tasa BCV</label><div class="input-group"><input id="ch-rate" class="input lg tnum" inputmode="decimal" value="${fmtIn(st.tasa)}"><span class="suffix">Bs/$</span></div>
          ${rate && !rate.esHoy ? `<span class="hint" style="color:var(--warn)">Es la tasa del ${fmtDate(rate.fecha, { year: false })}. Actualízala si cambió.</span>` : !rate ? `<span class="hint" style="color:var(--warn)">No hay tasa registrada hoy.</span>` : `<span class="hint">Tasa de hoy. Puedes editarla.</span>`}</div>
        <div class="field"><label for="ch-bs">Monto en bolívares</label><div class="input-group"><input id="ch-bs" class="input lg tnum" inputmode="decimal" value="${fmtIn(st.montoBs)}"><span class="suffix">Bs</span></div></div>
      </div>
      <div class="grid-2">
        <div class="field"><label for="ch-ref">Referencia ${NEEDS_REF.includes(st.metodo) ? "" : '<span class="muted">(opcional)</span>'}</label><input id="ch-ref" class="input" inputmode="${st.metodo === "pago_movil" || st.metodo === "transferencia" || st.metodo === "punto" ? "numeric" : "text"}" placeholder="Últimos dígitos de la operación" value="${esc(st.referencia)}"></div>
        <div class="field"><span class="label">Capture del pago <span class="muted">(opcional)</span></span>
          <label class="drop" style="min-height:46px;padding:10px;grid-auto-flow:column;justify-content:center;gap:10px">${st.comprobante ? `<img src="${st.comprobante}" style="height:46px;border-radius:6px" alt="">Cambiar imagen` : `${icon("image-up")}Subir imagen`}<input type="file" accept="image/*" data-file></label></div>
      </div>` : ""}`;

    // Eventos
    form.querySelector("[data-change]")?.addEventListener("click", () => { st.member = null; st.montoUSD = st.montoBs = null; draw(); });
    const q = form.querySelector("#ch-q");
    if (q) {
      const res = form.querySelector("[data-results]");
      q.oninput = debounce(() => {
        const t = norm(q.value).trim();
        if (!t) { res.hidden = true; return; }
        const found = members.filter((x) => x.estado !== "pendiente" && norm(`${x.nombre} ${x.cedula} ${x.telefono}`).includes(t)).slice(0, 8);
        res.hidden = false;
        res.innerHTML = found.length ? found.map((x) => `<div class="list-row" data-pick="${x.id}">${avatar(x)}<div class="grow"><div class="primary-text">${esc(x.nombre)}</div><div class="secondary-text">${esc(x.cedula)} · ${esc(x.telefono)}</div></div>${statePill(computeState(x))}</div>`).join("") : `<p class="muted small" style="padding:14px 18px">Nadie coincide con “${esc(q.value)}”.</p>`;
      }, 120);
      form.querySelector("[data-results]").onclick = (e) => {
        const p = e.target.closest("[data-pick]");
        if (!p) return;
        st.member = members.find((x) => x.id === p.dataset.pick);
        st.planId = st.member.planId || st.planId;
        st.montoUSD = st.montoBs = null;
        draw();
      };
    }
    form.querySelectorAll("[data-tipo]").forEach((b) => (b.onclick = () => { st.tipo = b.dataset.tipo; st.montoUSD = st.montoBs = null; draw(); }));
    form.querySelector("#ch-plan")?.addEventListener("change", (e) => { st.planId = e.target.value; st.montoUSD = st.montoBs = null; draw(); });
    form.querySelectorAll("[data-met]").forEach((b) => (b.onclick = () => { st.metodo = b.dataset.met; readInputs(); draw(); }));
    const iU = form.querySelector("#ch-usd"), iR = form.querySelector("#ch-rate"), iB = form.querySelector("#ch-bs");
    if (iU) {
      iU.oninput = () => { st.montoUSD = parseAmount(iU.value) || 0; st.montoBs = round2(st.montoUSD * st.tasa); iB.value = fmtIn(st.montoBs); summary(); };
      iR.oninput = () => { st.tasa = parseAmount(iR.value) || 0; st.montoBs = round2(st.montoUSD * st.tasa); iB.value = fmtIn(st.montoBs); summary(); };
      iB.oninput = () => { st.montoBs = parseAmount(iB.value) || 0; st.montoUSD = st.tasa ? round2(st.montoBs / st.tasa) : 0; iU.value = fmtIn(st.montoUSD); summary(); };
      form.querySelector("#ch-ref").oninput = (e) => (st.referencia = e.target.value.trim());
      form.querySelector("[data-file]").onchange = async (e) => {
        try { st.comprobante = await compressImage(e.target.files[0]); readInputs(); draw(); }
        catch (ex) { toast(ex.message, "bad"); }
      };
    }
    summary();
  };

  function readInputs() {
    const ref = form.querySelector("#ch-ref"); if (ref) st.referencia = ref.value.trim();
  }

  function summary() {
    const el = m.el.querySelector("[data-summary]");
    const mem = st.member;
    if (!mem) { el.textContent = "Busca y elige al socio."; return; }
    const plan = activePlans.find((p) => p.id === st.planId);
    if (st.tipo === "renovacion") {
      const r = renewalDates(mem, plan);
      const debt = debtFrom(plan, st.montoUSD);
      el.innerHTML = `Nuevo vencimiento: <b style="color:var(--ink)">${fmtDate(r.hasta)}</b> <span class="muted">(${r.continua ? "sigue desde su vencimiento" : "desde hoy"})</span>${debt > 0 ? ` · queda debiendo <b style="color:var(--warn)">${usd(debt)}</b>` : ""}`;
    } else {
      const rest = Math.max(0, round2((+mem.deudaUSD || 0) - st.montoUSD));
      el.innerHTML = `Deuda después del abono: <b style="color:var(--ink)">${usd(rest)}</b>`;
    }
  }

  draw();

  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    readInputs();
    const mem = st.member;
    if (!mem) return toast("Elige al socio que está pagando.", "warn");
    if (!(st.montoUSD > 0)) { form.querySelector("#ch-usd")?.setAttribute("aria-invalid", "true"); return toast("El monto debe ser mayor que cero.", "warn"); }
    if (!(st.tasa > 0)) { form.querySelector("#ch-rate")?.setAttribute("aria-invalid", "true"); return toast("Registra la tasa BCV del día.", "warn"); }
    if (NEEDS_REF.includes(st.metodo) && !st.referencia) { form.querySelector("#ch-ref")?.setAttribute("aria-invalid", "true"); form.querySelector("#ch-ref")?.focus(); return toast("Este método necesita el número de referencia.", "warn"); }
    if (st.tipo === "abono" && st.montoUSD > (+mem.deudaUSD || 0) + 0.01) return toast(`El abono no puede ser mayor que la deuda (${usd(mem.deudaUSD)}).`, "warn");
    const dup = st.referencia && (await db.list(gp("payments"), { where: [["referencia", "==", st.referencia]] })).find((p) => p.metodo === st.metodo && p.estado !== "rechazado" && p.estado !== "anulado");
    if (dup) {
      const go = await confirmDialog({ title: "Referencia repetida", text: `Ya existe un pago de ${esc(dup.memberNombre)} por ${usd(dup.montoUSD)} con la referencia ${esc(st.referencia)} (${fmtDate(dup.fecha)}). ¿Registrar de todos modos?`, ok: "Registrar igual" });
      if (!go) return;
    }
    try {
      const plan = activePlans.find((p) => p.id === st.planId);
      const fresh = await db.get(gp(`members/${mem.id}`));
      const payId = db.newId(gp("payments"));
      const comp = st.comprobante ? await db.uploadImage(`gyms/${session.gymId}/comprobantes/${payId}.jpg`, st.comprobante) : null;
      const pay = {
        memberId: mem.id, memberNombre: fresh.nombre, planId: st.tipo === "renovacion" ? plan.id : null, planNombre: st.tipo === "renovacion" ? plan.nombre : null,
        tipo: st.tipo, montoUSD: round2(st.montoUSD), tasa: round2(st.tasa), montoBs: round2(st.montoBs), metodo: st.metodo,
        referencia: st.referencia, comprobanteURL: comp, estado: "aprobado", fecha: today(), ts: Date.now(),
        registradoPor: session.user.uid, registradoNombre: session.nombre, aprobadoPor: session.user.uid,
      };
      const ops = [{ op: "set", path: gp(`payments/${payId}`), data: pay }];
      const { memberPatch, extra } = applyPaymentToMember(fresh, plan, pay);
      Object.assign(pay, extra);
      ops.push({ op: "update", path: gp(`members/${mem.id}`), data: memberPatch });
      ops.push(auditOp("cobro", { entidad: "payments", entidadId: payId, antes: { fechaVence: fresh.fechaVence, deudaUSD: fresh.deudaUSD || 0 }, despues: { ...memberPatch, montoUSD: pay.montoUSD, metodo: pay.metodo } }));
      await db.batch(ops);
      m.close();
      toast(st.tipo === "renovacion" ? `Pago registrado. ${fresh.nombre.split(" ")[0]} queda activo hasta el ${fmtDate(memberPatch.fechaVence)}.` : `Abono registrado. Deuda: ${usd(memberPatch.deudaUSD)}`);
      onDone?.();
      openReceipt({ id: payId, ...pay }, { ...fresh, ...memberPatch });
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

/**
 * Calcula los cambios en el socio al aprobar un pago.
 * Renovación: extiende fechaVence (desde el vencimiento si seguía activo,
 * desde hoy si estaba vencido) y suma deuda si pagó menos del precio.
 * Abono: resta de la deuda.
 */
export function applyPaymentToMember(member, plan, pay) {
  if (pay.tipo === "abono") {
    const nueva = Math.max(0, round2((+member.deudaUSD || 0) - pay.montoUSD));
    return { memberPatch: { deudaUSD: nueva }, extra: { abonoAplicado: round2((+member.deudaUSD || 0) - nueva) } };
  }
  const r = renewalDates(member, plan);
  const deudaGen = debtFrom(plan, pay.montoUSD);
  const patch = {
    fechaVence: r.hasta,
    planId: plan.id,
    estado: "activo",
    deudaUSD: round2((+member.deudaUSD || 0) + deudaGen),
    ultimoPago: today(),
  };
  if (!r.continua) patch.fechaInicio = today();
  return { memberPatch: patch, extra: { venceAntes: member.fechaVence || null, venceDespues: r.hasta, deudaGenerada: deudaGen } };
}

function fmtIn(n, dec = 2) { return n || n === 0 ? round2(n).toFixed(dec).replace(".", ",") : ""; }

// ---------------------------------------------------------------------
// Detalle de un pago: aprobar / rechazar / anular / recibo
// ---------------------------------------------------------------------
export async function openPaymentDetail(id) {
  const p = await db.get(gp(`payments/${id}`));
  if (!p) return toast("Ese pago ya no existe.", "bad");
  const mem = await db.get(gp(`members/${p.memberId}`));
  const met = METHODS[p.metodo] || { label: p.metodo };
  const isPending = p.estado === "pendiente";

  const m = modal({
    title: isPending ? "Revisar comprobante" : "Detalle del pago", size: p.comprobanteURL ? "wide" : "",
    body: `<div class="${p.comprobanteURL ? "grid-2" : ""}" style="gap:20px;align-items:start">
      ${p.comprobanteURL ? `<img class="receipt-img" src="${esc(p.comprobanteURL)}" alt="Capture del pago" data-zoom>` : ""}
      <div class="stack">
        <div class="row">${avatar(mem || { nombre: p.memberNombre }, "lg")}<div class="grow"><div style="font-weight:700;font-size:17px">${esc(mem?.nombre || p.memberNombre)}</div><div class="small muted">${esc(mem?.cedula || "")} ${mem ? "· " + statePill(computeState(mem)) : ""}</div></div></div>
        <div class="status-banner"><div class="grow"><div class="big">${usd(p.montoUSD)}</div><div class="small muted tnum">${bs(p.montoBs)} · tasa ${bs(p.tasa)}</div></div>${payPill(p.estado)}</div>
        <dl class="kv">
          <div><dt>Método</dt><dd>${met.label}</dd></div>
          <div><dt>Referencia</dt><dd class="tnum">${esc(p.referencia || "—")}</dd></div>
          <div><dt>Tipo</dt><dd>${p.tipo === "abono" ? "Abono a deuda" : "Renovación · " + esc(p.planNombre || "")}</dd></div>
          <div><dt>Fecha</dt><dd>${fmtDateTime(p.ts)}</dd></div>
          ${p.venceDespues ? `<div><dt>Período</dt><dd>hasta ${fmtDate(p.venceDespues)}</dd></div>` : ""}
          ${p.deudaGenerada ? `<div><dt>Quedó debiendo</dt><dd style="color:var(--warn)">${usd(p.deudaGenerada)}</dd></div>` : ""}
          <div><dt>${p.reportadoPorSocio ? "Reportado por" : "Registrado por"}</dt><dd>${p.reportadoPorSocio ? "El socio, desde su portal" : esc(p.registradoNombre || "—")}</dd></div>
          ${p.motivoRechazo ? `<div class="span-2"><dt>Motivo del rechazo</dt><dd>${esc(p.motivoRechazo)}</dd></div>` : ""}
          ${p.motivoAnulacion ? `<div class="span-2"><dt>Motivo de anulación</dt><dd>${esc(p.motivoAnulacion)}</dd></div>` : ""}
        </dl>
        ${isPending && mem ? `<p class="small muted">${approvePreview(mem, p)}</p>` : ""}
      </div></div>`,
    foot: isPending
      ? `<button class="btn danger" data-reject>${icon("x")}Rechazar</button><span class="grow"></span><button class="btn ok lg" data-approve>${icon("check")}Aprobar pago</button>`
      : `${p.estado === "aprobado" && can.annulPayments() ? `<button class="btn danger" data-annul>${icon("ban")}Anular</button>` : ""}<span class="grow"></span>${p.estado === "aprobado" ? `<button class="btn primary" data-receipt>${icon("receipt")}Ver recibo</button>` : `<button class="btn" data-close>Cerrar</button>`}`,
  });

  m.el.querySelector("[data-zoom]")?.addEventListener("click", () => viewImage(p.comprobanteURL));
  m.el.querySelector("[data-receipt]")?.addEventListener("click", () => openReceipt(p, mem));

  m.el.querySelector("[data-approve]")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try {
      const fresh = await db.get(gp(`members/${p.memberId}`));
      const plan = p.tipo === "abono" ? null : (await db.get(gp(`plans/${p.planId || fresh.planId}`))) || { id: fresh.planId, duracionDias: 30, precioUSD: p.montoUSD };
      const { memberPatch, extra } = applyPaymentToMember(fresh, plan, p);
      const patchPay = { estado: "aprobado", aprobadoPor: session.user.uid, aprobadoNombre: session.nombre, aprobadoTs: Date.now(), ...extra };
      await db.batch([
        { op: "update", path: gp(`payments/${id}`), data: patchPay },
        { op: "update", path: gp(`members/${p.memberId}`), data: memberPatch },
        auditOp("aprobar_comprobante", { entidad: "payments", entidadId: id, antes: { estado: "pendiente", fechaVence: fresh.fechaVence }, despues: { estado: "aprobado", ...memberPatch } }),
      ]);
      m.close();
      toast(`Pago aprobado. ${fresh.nombre.split(" ")[0]} vence el ${fmtDate(memberPatch.fechaVence || fresh.fechaVence)}.`);
      offerNotify(fresh, "pagoAprobado", { monto: usd(p.montoUSD), fecha: fmtDate(memberPatch.fechaVence || fresh.fechaVence) });
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  }));

  m.el.querySelector("[data-reject]")?.addEventListener("click", async () => {
    const motivo = await confirmDialog({ title: "Rechazar comprobante", text: "El socio verá el motivo en su portal.", ok: "Rechazar pago", danger: true, input: { label: "Motivo", placeholder: "Ej. La referencia no aparece en el banco", required: true } });
    if (!motivo) return;
    try {
      await db.batch([
        { op: "update", path: gp(`payments/${id}`), data: { estado: "rechazado", motivoRechazo: motivo, aprobadoPor: session.user.uid, aprobadoNombre: session.nombre, aprobadoTs: Date.now() } },
        auditOp("rechazar_comprobante", { entidad: "payments", entidadId: id, antes: { estado: "pendiente" }, despues: { estado: "rechazado", motivo } }),
      ]);
      m.close();
      toast("Comprobante rechazado.", "info");
      if (mem) offerNotify(mem, "pagoRechazado", { monto: usd(p.montoUSD) });
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });

  m.el.querySelector("[data-annul]")?.addEventListener("click", async () => {
    const motivo = await confirmDialog({ title: "Anular pago", text: `Se anula el pago de ${usd(p.montoUSD)}. ${p.tipo === "renovacion" ? "Si fue el último pago del socio, su vencimiento vuelve a la fecha anterior." : "La deuda del socio vuelve a sumar este abono."} Queda registrado en la auditoría.`, ok: "Anular pago", danger: true, input: { label: "Motivo de la anulación", required: true } });
    if (!motivo) return;
    try {
      const fresh = await db.get(gp(`members/${p.memberId}`));
      const patch = {};
      if (p.tipo === "abono") patch.deudaUSD = round2((+fresh.deudaUSD || 0) + (+p.abonoAplicado || +p.montoUSD));
      else {
        if (fresh.fechaVence === p.venceDespues) patch.fechaVence = p.venceAntes || null;
        if (p.deudaGenerada) patch.deudaUSD = Math.max(0, round2((+fresh.deudaUSD || 0) - p.deudaGenerada));
      }
      const ops = [
        { op: "update", path: gp(`payments/${id}`), data: { estado: "anulado", motivoAnulacion: motivo, anuladoPor: session.user.uid, anuladoTs: Date.now() } },
        auditOp("anular_pago", { entidad: "payments", entidadId: id, antes: { estado: "aprobado", fechaVence: fresh.fechaVence, deudaUSD: fresh.deudaUSD }, despues: { estado: "anulado", ...patch }, nota: motivo }),
      ];
      if (Object.keys(patch).length) ops.push({ op: "update", path: gp(`members/${p.memberId}`), data: patch });
      await db.batch(ops);
      m.close();
      toast("Pago anulado.", "info");
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

function approvePreview(mem, p) {
  if (p.tipo === "abono") return `Al aprobar, la deuda baja a ${usd(Math.max(0, (+mem.deudaUSD || 0) - p.montoUSD))}.`;
  const r = renewalDates(mem, { duracionDias: 30, ...(p._plan || {}) });
  return `Al aprobar se renueva automáticamente ${r.continua ? "desde su fecha de vencimiento" : "desde hoy (estaba vencido)"}.`;
}

/** Tras aprobar/rechazar: ofrecer avisar al socio por WhatsApp */
function offerNotify(mem, key, vars) {
  if (!mem?.telefono) return;
  const textos = session.gym?.configAlertas?.textos || DEFAULT_ALERT_TEXTS;
  const msg = fillTemplate(textos[key] || DEFAULT_ALERT_TEXTS[key], { nombre: mem.nombre.split(" ")[0], gym: session.gym?.nombre, link: `${location.origin}${location.pathname}#/login`, ...vars });
  const mm = modal({
    title: "¿Avisar al socio?", size: "narrow",
    body: `<div class="stack"><p class="muted small">Se abrirá WhatsApp con este mensaje para ${esc(mem.nombre)} (${esc(mem.telefono)}):</p><div class="rules-box">${esc(msg)}</div></div>`,
    foot: `<button class="btn ghost" data-close>Ahora no</button><button class="btn ok" data-wa>${icon("message-circle")}Enviar por WhatsApp</button>`,
  });
  mm.el.querySelector("[data-wa]").onclick = () => { sendWhatsApp({ telefono: mem.telefono, mensaje: msg }); mm.close(); };
}

// ---------------------------------------------------------------------
// Recibo digital
// ---------------------------------------------------------------------
export function openReceipt(p, mem) {
  const gym = session.gym || {};
  const nro = "R-" + String(p.id).slice(0, 6).toUpperCase();
  const met = METHODS[p.metodo]?.label || p.metodo;
  const m = modal({
    title: "Recibo de pago", size: "narrow",
    body: `<div style="background:var(--ink);color:#141414;border-radius:18px;padding:22px" data-paper>
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div><div style="font-weight:800;font-size:18px;letter-spacing:-.02em">${esc(gym.nombre || "")}</div><div style="font-size:12px;color:#5a5852">${esc(gym.direccion || "")}</div></div>
        <div style="text-align:right;font-size:12px;color:#5a5852">Recibo<br><b style="color:#141414;font-size:14px;white-space:nowrap" class="tnum">${nro}</b></div>
      </div>
      <div style="border-top:1px dashed #c9c6bd;margin:16px 0"></div>
      <div style="font-size:13px;color:#5a5852">Recibimos de</div>
      <div style="font-weight:700;font-size:16px">${esc(mem?.nombre || p.memberNombre)}</div>
      <div style="font-size:13px;color:#5a5852">${esc(mem?.cedula || "")}</div>
      <div style="font-size:40px;font-weight:800;letter-spacing:-.04em;margin:14px 0 2px" class="tnum">${usd(p.montoUSD)}</div>
      <div style="font-size:13px;color:#5a5852" class="tnum">${bs(p.montoBs)} a tasa BCV ${bs(p.tasa)}</div>
      <div style="border-top:1px dashed #c9c6bd;margin:16px 0"></div>
      <table style="width:100%;font-size:13.5px;border-collapse:collapse" class="tnum">
        ${[["Concepto", p.tipo === "abono" ? "Abono a deuda" : `Plan ${p.planNombre || ""}`], ["Método", met], ["Referencia", p.referencia || "—"], ["Fecha", fmtDateTime(p.ts)], p.venceDespues ? ["Válido hasta", fmtDate(p.venceDespues)] : null, p.deudaGenerada ? ["Saldo pendiente", usd(p.deudaGenerada)] : null].filter(Boolean).map(([k, v]) => `<tr><td style="color:#5a5852;padding:4px 0">${k}</td><td style="text-align:right;font-weight:600">${esc(v)}</td></tr>`).join("")}
      </table>
      <div style="font-size:11px;color:#8a877f;margin-top:16px">Atendido por ${esc(p.registradoNombre || p.aprobadoNombre || "recepción")} · Generado con GymControl</div>
    </div>`,
    foot: `<button class="btn" data-pdf>${icon("download")}PDF</button><span class="grow"></span>${mem?.telefono ? `<button class="btn ok" data-wa>${icon("message-circle")}Enviar por WhatsApp</button>` : `<button class="btn" data-close>Listo</button>`}`,
  });
  m.el.querySelector("[data-wa]")?.addEventListener("click", () => {
    const txt = `*${gym.nombre}* · Recibo ${nro}\n${mem.nombre}\n${p.tipo === "abono" ? "Abono a deuda" : `Plan ${p.planNombre}`}\nMonto: ${usd(p.montoUSD)} (${bs(p.montoBs)} a ${bs(p.tasa)})\nMétodo: ${met}${p.referencia ? ` · Ref. ${p.referencia}` : ""}\n${p.venceDespues ? `Válido hasta: ${fmtDate(p.venceDespues)}\n` : ""}¡Gracias por entrenar con nosotros!`;
    sendWhatsApp({ telefono: mem.telefono, mensaje: txt });
  });
  m.el.querySelector("[data-pdf]").addEventListener("click", (e) => busy(e.currentTarget, async () => {
    await loadScript("vendor/jspdf.umd.min.js");
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: [80, 150] });
    let y = 10;
    const line = (t, size = 9, bold = false, align = "left") => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.text(String(t), align === "right" ? 74 : 6, y, { align }); };
    line(gym.nombre || "", 12, true); y += 5; line(gym.direccion || "", 7); y += 5; line(`Recibo ${nro}`, 9, true); y += 4;
    doc.setLineDashPattern([1, 1], 0); doc.line(6, y, 74, y); y += 6;
    line("Recibimos de", 8); y += 4; line(mem?.nombre || p.memberNombre, 10, true); y += 4; line(mem?.cedula || "", 8); y += 9;
    line(usd(p.montoUSD), 20, true); y += 5; line(`${bs(p.montoBs)} a tasa BCV ${bs(p.tasa)}`, 8); y += 5;
    doc.line(6, y, 74, y); y += 6;
    [["Concepto", p.tipo === "abono" ? "Abono a deuda" : `Plan ${p.planNombre || ""}`], ["Método", met], ["Referencia", p.referencia || "—"], ["Fecha", fmtDateTime(p.ts)], p.venceDespues ? ["Válido hasta", fmtDate(p.venceDespues)] : null, p.deudaGenerada ? ["Saldo pendiente", usd(p.deudaGenerada)] : null].filter(Boolean).forEach(([k, v]) => { line(k, 8); line(v, 8, true, "right"); y += 5; });
    y += 4; line("Generado con GymControl", 6);
    doc.save(`${nro}.pdf`);
  }));
}

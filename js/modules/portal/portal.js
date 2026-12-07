// =====================================================================
// Portal del socio (PWA): Mi QR, Mi plan, Reportar pago, Mis pagos.
// El socio solo ve sus propios datos (lo garantizan las reglas).
// Fase 2 agregará: Clases, Mi rutina y progreso.
// =====================================================================
import { db } from "../../core/backend.js";
import { session, gp, getRate, applyTheme } from "../../core/session.js";
import { icon, toast, busy, modal, confirmDialog, compressImage, friendlyError, empty, payPill, statePill, viewImage } from "../../core/ui.js";
import { esc, initials, today, fmtDate, fmtDateTime, usd, bs, round2, parseAmount, copyText } from "../../core/util.js";
import { computeState, daysLeft, METHODS, REPORTABLE, STATES, qrPayload } from "../../core/domain.js";
import { qrSvg } from "../qr.js";
import { DEMO } from "../../config.js";

const TABS = [
  { id: "", label: "Mi QR", icon: "qr-code" },
  { id: "plan", label: "Mi plan", icon: "calendar-check" },
  { id: "pagar", label: "Pagar", icon: "send" },
  { id: "pagos", label: "Mis pagos", icon: "receipt" },
];

export async function render(view, params) {
  sessionStorage.removeItem("gc_just_registered");
  const tab = params[0] || "";
  const gym = session.gym || {};
  applyTheme(gym);
  document.title = `${TABS.find((t) => t.id === tab)?.label || "Portal"} · ${gym.nombre || ""}`;

  view.el.innerHTML = `<div class="portal">
    <header class="portal-head">
      <span class="gym-logo">${gym.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym.nombre))}</span>
      <div class="grow"><div style="font-weight:700">${esc(gym.nombre || "")}</div><div class="xs muted">Portal del socio</div></div>
      <button class="btn ghost icon" data-menu aria-label="Cuenta">${icon("circle-user-round")}</button>
    </header>
    <div data-body class="view-enter"><div class="skel" style="height:420px;border-radius:26px"></div></div>
  </div>
  <nav class="bottombar always" aria-label="Portal">
    ${TABS.map((t) => `<a href="#/portal${t.id ? "/" + t.id : ""}" ${t.id === tab ? 'aria-current="page"' : ""}>${icon(t.icon)}${t.label}</a>`).join("")}
  </nav>`;
  view.el.querySelector("[data-menu]").onclick = () => {
    const m = modal({
      title: "Mi cuenta", size: "narrow",
      body: `<div class="stack"><p class="muted small">${esc(session.user?.email || "")}</p>
        <div class="small"><b>${esc(gym.nombre)}</b><br><span class="muted">${esc(gym.direccion || "")}</span>${gym.telefono ? `<br><span class="muted">${esc(gym.telefono)}</span>` : ""}</div>
        ${gym.horario?.semana ? `<div class="small"><b>Horario</b><br><span class="muted">Lun–vie: ${esc(gym.horario.semana)}${gym.horario.sabado ? `<br>Sábado: ${esc(gym.horario.sabado)}` : ""}${gym.horario.domingo ? `<br>Domingo: ${esc(gym.horario.domingo)}` : ""}</span></div>` : ""}
        <button class="btn danger block" data-out>${icon("log-out")}Cerrar sesión</button></div>`,
    });
    m.el.querySelector("[data-out]").onclick = async () => { m.close(); await db.auth.signOut(); };
  };

  const body = view.el.querySelector("[data-body]");
  const plans = await db.list(gp("plans")).catch(() => []);
  let unsub = db.watchDoc(gp(`members/${session.memberId}`), async (mem) => {
    if (!mem) { body.innerHTML = empty({ icon: "user-x", title: "No encontramos tu ficha", text: "Habla con recepción para que revisen tu registro." }); return; }
    const plan = plans.find((p) => p.id === mem.planId);
    if (tab === "") await drawQR(body, mem, plan, gym);
    else if (tab === "plan") drawPlan(body, mem, plan, gym);
    else if (tab === "pagar") await drawPay(body, mem, plan, gym, plans);
    else if (tab === "pagos") await drawHistory(body, mem);
  });

  // Mantener la pantalla encendida en "Mi QR"
  let lock = null;
  if (tab === "" && "wakeLock" in navigator) navigator.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
  return () => { unsub?.(); lock?.release?.(); };
}

// ---------------- Mi QR ----------------
async function drawQR(body, mem, plan, gym) {
  const st = computeState(mem);
  const s = STATES[st];
  const d = daysLeft(mem);
  body.innerHTML = `<div class="stack" style="gap:18px">
    <div class="qr-card">
      <div class="gymtag"><span class="gym-logo">${gym.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym.nombre))}</span>${esc(gym.nombre)}</div>
      <div class="qr">${await qrSvg(qrPayload(session.gymId, mem.id, mem.qrToken))}</div>
      <div><div class="who">${esc(mem.nombre)}</div><div class="ced">${esc(mem.cedula)}</div></div>
      <span class="pill ${s.tone}" style="background:${s.tone === "ok" ? "#d7f5e4" : s.tone === "warn" ? "#fbefc6" : s.tone === "bad" ? "#fde0e0" : "#e7e5df"};color:${s.tone === "ok" ? "#0c6b37" : s.tone === "warn" ? "#7a5800" : s.tone === "bad" ? "#a3171a" : "#4d4b46"};height:30px;font-size:13.5px">${icon(s.icon)}${st === "activo" || st === "por_vencer" ? (d === 0 ? "Vence hoy" : `Vence el ${fmtDate(mem.fechaVence, { year: false })}`) : s.label}</span>
    </div>
    <p class="small muted" style="text-align:center">${icon("sun", "i-sm")} Sube el brillo y muestra este código en la entrada.</p>
    ${["vencido", "por_vencer", "inactivo"].includes(st) ? `<a class="btn primary lg block" href="#/portal/pagar">${icon("send")}${st === "por_vencer" ? "Renovar ahora" : "Reportar mi pago"}</a>` : ""}
  </div>`;
}

// ---------------- Mi plan ----------------
function drawPlan(body, mem, plan, gym) {
  const st = computeState(mem);
  const d = daysLeft(mem);
  const total = plan?.duracionDias || 30;
  const pct = d === null ? 0 : Math.max(0, Math.min(1, d / total));
  const color = st === "activo" ? "var(--ok)" : st === "por_vencer" ? "var(--warn)" : "var(--bad)";
  body.innerHTML = `<div class="stack">
    <div class="due">
      <div class="row"><span class="small muted grow">${st === "congelado" ? "Membresía congelada" : d === null ? "Sin plan activo" : d >= 0 ? "Te quedan" : "Tu plan venció hace"}</span>${statePill(st)}</div>
      ${d !== null && st !== "congelado" ? `<div class="days">${Math.abs(d)}<small>${Math.abs(d) === 1 ? "día" : "días"}</small></div>
      <div class="daybar"><span style="width:${pct * 100}%;background:${color}"></span></div>` : ""}
    </div>
    <div class="panel pad"><dl class="kv">
      <div><dt>Plan</dt><dd>${esc(plan?.nombre || "—")}</dd></div>
      <div><dt>Precio</dt><dd>${plan ? usd(plan.precioUSD) : "—"}</dd></div>
      <div><dt>Desde</dt><dd>${fmtDate(mem.fechaInicio)}</dd></div>
      <div><dt>Vence</dt><dd>${fmtDate(mem.fechaVence)}</dd></div>
      ${plan?.horarioPermitido ? `<div><dt>Horario</dt><dd>${plan.horarioPermitido.desde}–${plan.horarioPermitido.hasta}</dd></div>` : ""}
      <div><dt>Deuda</dt><dd style="color:${+mem.deudaUSD > 0 ? "var(--warn)" : "inherit"}">${usd(mem.deudaUSD || 0)}</dd></div>
      <div><dt>Última visita</dt><dd>${mem.ultimaVisita ? fmtDate(mem.ultimaVisita) : "—"}</dd></div>
    </dl></div>
    <a class="btn primary lg block" href="#/portal/pagar">${icon("send")}Renovar o pagar</a>
  </div>`;
}

// ---------------- Reportar pago ----------------
async function drawPay(body, mem, plan, gym, plans) {
  const [rate, mine] = await Promise.all([getRate().catch(() => null), db.list(gp("payments"), { where: [["memberId", "==", mem.id]] }).catch(() => [])]);
  const pending = mine.filter((p) => p.estado === "pendiente").sort((a, b) => b.ts - a.ts)[0];
  const dp = gym.datosPago || {};
  const st = { metodo: dp.pagoMovil?.telefono ? "pago_movil" : "zelle", tipo: "renovacion", montoUSD: plan?.precioUSD || 0, ref: "", img: null };
  const deuda = +mem.deudaUSD || 0;

  const methodData = (k) => {
    if (k === "pago_movil" || k === "transferencia") return dp.pagoMovil?.telefono ? [["Banco", dp.pagoMovil.banco], ["Teléfono", dp.pagoMovil.telefono], ["Cédula/RIF", dp.pagoMovil.cedula], ["Titular", dp.pagoMovil.titular]] : null;
    if (k === "zelle") return dp.zelle?.correo ? [["Correo", dp.zelle.correo], ["Titular", dp.zelle.titular]] : null;
    if (k === "binance") return dp.binance?.id ? [["Pay ID", dp.binance.id], ["Correo", dp.binance.correo]] : null;
  };

  const draw = () => {
    const isBs = METHODS[st.metodo].bs;
    const montoBs = rate ? round2(st.montoUSD * rate.tasa) : null;
    const data = methodData(st.metodo);
    body.innerHTML = `<div class="stack">
      <h1 style="font-size:24px">Reportar pago</h1>
      ${pending ? `<div class="status-banner warn">${icon("hourglass", "i-lg")}<div class="grow small"><b>Tienes un pago por aprobar</b><br>${usd(pending.montoUSD)} · ${METHODS[pending.metodo]?.label} · enviado ${fmtDateTime(pending.ts)}. Recepción lo revisará pronto.</div></div>` : ""}
      <div class="field"><span class="label">¿Cómo pagaste?</span>
        <div class="method-grid" style="grid-template-columns:repeat(2,1fr)">${REPORTABLE.map((k) => `<button type="button" data-met="${k}" aria-pressed="${st.metodo === k}">${icon(METHODS[k].icon)}${METHODS[k].label}</button>`).join("")}</div></div>
      <div class="panel pad stack-sm">
        <span class="small muted">Datos para pagar</span>
        ${data ? `<div class="pay-data">${data.filter(([, v]) => v).map(([k, v]) => `<div class="row"><div><div class="xs muted">${k}</div><div style="font-weight:650" class="tnum">${esc(v)}</div></div><button class="copy-btn" data-copy="${esc(v)}">${icon("copy", "i-sm")}Copiar</button></div>`).join("")}</div>` : `<p class="small muted">El gimnasio no ha cargado datos para este método. Pregunta en recepción.</p>`}
      </div>
      ${deuda > 0 ? `<div class="seg"><button type="button" data-tipo="renovacion" aria-pressed="${st.tipo === "renovacion"}">Renovar plan</button><button type="button" data-tipo="abono" aria-pressed="${st.tipo === "abono"}">Pagar deuda (${usd(deuda)})</button></div>` : ""}
      <div class="due" style="gap:2px">
        <span class="small muted">${st.tipo === "abono" ? "Monto del abono" : `Monto · ${esc(plan?.nombre || "")}`}</span>
        <div class="row" style="align-items:baseline"><span class="days" style="font-size:44px">${usd(st.montoUSD)}</span>${isBs && montoBs ? `<span class="muted tnum" style="font-weight:600">${bs(montoBs)}</span>` : ""}</div>
        ${isBs ? `<span class="xs muted">${rate ? `Tasa BCV ${bs(rate.tasa)} del ${fmtDate(rate.fecha, { year: false })}` : "Pregunta la tasa del día en recepción."}</span>` : ""}
        <button type="button" class="btn ghost sm" style="justify-self:start;margin-top:6px" data-other>Pagué otro monto</button>
      </div>
      <div class="field"><label for="pp-ref">Número de referencia</label><input id="pp-ref" class="input lg tnum" inputmode="${isBs ? "numeric" : "text"}" placeholder="${isBs ? "Últimos 6 dígitos" : "Código de la operación"}" value="${esc(st.ref)}"></div>
      <div class="field"><span class="label">Capture del pago</span>
        <label class="drop" data-drop>${st.img ? `<img src="${st.img}" alt="Capture">` : `${icon("image-up", "i-lg")}<span>Toca para subir el capture</span><span class="xs">JPG o PNG</span>`}<input type="file" accept="image/*" data-file></label></div>
      <button class="btn primary lg block" data-send>${icon("send")}Enviar comprobante</button>
      <p class="xs muted" style="text-align:center">Cuando recepción lo apruebe, tu plan se renueva automáticamente.</p>
    </div>`;

    body.querySelectorAll("[data-met]").forEach((b) => (b.onclick = () => { st.ref = body.querySelector("#pp-ref").value; st.metodo = b.dataset.met; draw(); }));
    body.querySelectorAll("[data-tipo]").forEach((b) => (b.onclick = () => { st.tipo = b.dataset.tipo; st.montoUSD = st.tipo === "abono" ? deuda : plan?.precioUSD || 0; draw(); }));
    body.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => { copyText(b.dataset.copy); toast("Copiado."); }));
    body.querySelector("#pp-ref").oninput = (e) => (st.ref = e.target.value.trim());
    body.querySelector("[data-other]").onclick = async () => {
      const v = await confirmDialog({ title: "¿Cuánto pagaste?", text: "Escribe el monto en dólares. Si pagas menos del precio del plan, la diferencia queda como deuda.", ok: "Usar este monto", input: { label: "Monto en dólares", required: true } });
      const n = parseAmount(v);
      if (v && n > 0) { st.montoUSD = round2(n); draw(); }
    };
    body.querySelector("[data-file]").onchange = async (e) => {
      try { st.img = await compressImage(e.target.files[0]); draw(); }
      catch (ex) { toast(ex.message, "bad"); }
    };
    body.querySelector("[data-send]").onclick = (e) => busy(e.currentTarget, async () => {
      if (!st.ref) { body.querySelector("#pp-ref").setAttribute("aria-invalid", "true"); body.querySelector("#pp-ref").focus(); return toast("Escribe el número de referencia.", "warn"); }
      if (!st.img) return toast("Sube el capture del pago.", "warn");
      if (!(st.montoUSD > 0)) return toast("El monto debe ser mayor que cero.", "warn");
      try {
        const id = db.newId(gp("payments"));
        const url = await db.uploadImage(`gyms/${session.gymId}/comprobantes/${id}.jpg`, st.img);
        const tasa = rate?.tasa || 0;
        await db.set(gp(`payments/${id}`), {
          memberId: mem.id, memberNombre: mem.nombre, planId: st.tipo === "abono" ? null : mem.planId, planNombre: st.tipo === "abono" ? null : plan?.nombre || "",
          tipo: st.tipo, montoUSD: round2(st.montoUSD), tasa, montoBs: round2(st.montoUSD * tasa), metodo: st.metodo, referencia: st.ref,
          comprobanteURL: url, estado: "pendiente", fecha: today(), ts: Date.now(), reportadoPorSocio: true, registradoPor: session.user.uid, aprobadoPor: null,
        });
        toast("¡Listo! Tu comprobante fue enviado a recepción.");
        location.hash = "#/portal/pagos";
      } catch (ex) { toast(friendlyError(ex), "bad"); }
    });
  };
  draw();
}

// ---------------- Mis pagos ----------------
async function drawHistory(body, mem) {
  const rows = (await db.list(gp("payments"), { where: [["memberId", "==", mem.id]] })).sort((a, b) => b.ts - a.ts);
  body.innerHTML = `<div class="stack"><h1 style="font-size:24px">Mis pagos</h1>
    ${rows.length ? `<div class="panel list">${rows.map((p) => `<div class="list-row" data-id="${p.id}">
      <span class="avatar">${icon(METHODS[p.metodo]?.icon || "wallet")}</span>
      <div class="grow"><div class="primary-text">${usd(p.montoUSD)} <span class="muted" style="font-weight:500">· ${METHODS[p.metodo]?.label || ""}</span></div>
        <div class="secondary-text">${fmtDateTime(p.ts)}${p.venceDespues && p.estado === "aprobado" ? ` · hasta ${fmtDate(p.venceDespues, { year: false })}` : ""}</div>
        ${p.estado === "rechazado" && p.motivoRechazo ? `<div class="xs" style="color:#ff7375;margin-top:4px">Motivo: ${esc(p.motivoRechazo)}</div>` : ""}</div>
      ${payPill(p.estado)}</div>`).join("")}</div>`
      : empty({ icon: "receipt", title: "Aún no tienes pagos", text: "Cuando pagues tu plan, verás aquí cada pago y su estado.", action: `<a class="btn primary" href="#/portal/pagar">${icon("send")}Reportar un pago</a>` })}
  </div>`;
  body.querySelectorAll("[data-id]").forEach((r) => (r.onclick = () => {
    const p = rows.find((x) => x.id === r.dataset.id);
    if (p.comprobanteURL) viewImage(p.comprobanteURL);
  }));
}

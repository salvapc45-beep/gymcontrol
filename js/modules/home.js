// =====================================================================
// Inicio: resumen del día para dueño y recepción
// (recepción no ve ingresos totales ni deuda total)
// =====================================================================
import { db } from "../core/backend.js";
import { session, can, gp, getRate } from "../core/session.js";
import { icon, avatar, statePill, countUp, empty, errorBox } from "../core/ui.js";
import { today, addDays, fmtLongToday, fmtDate, usd, usd0, bs, esc, loadScript, ago, fillTemplate, fmtTime } from "../core/util.js";
import { computeState, daysLeft, STATES, DEFAULT_ALERT_TEXTS } from "../core/domain.js";
import { sendWhatsApp } from "../core/whatsapp.js";
import { openRateDialog } from "./payments.js";

export async function render(view) {
  view.setTitle("Inicio");
  const money = can.seeMoney();
  if (can.charge()) view.setActions(`<a class="btn primary" href="#/cobros?nuevo=1">${icon("wallet")}Cobrar</a>`);

  view.el.innerHTML = `
    <div class="page-head"><div><h1>${greeting()}, ${esc(session.nombre.split(" ")[0])}</h1></div></div>
    <div class="today-line" data-today><span>${fmtLongToday()}</span></div>
    <div class="ledger" data-ledger>${Array.from({ length: 5 }, () => `<div><div class="skel" style="height:12px;width:60%"></div><div class="skel" style="height:30px;width:70%;margin-top:12px"></div></div>`).join("")}</div>
    <div class="compline" data-comp></div>
    <div class="home-grid">
      <section class="panel" data-expiring></section>
      <section class="panel" data-recent></section>
    </div>
    <section class="panel" data-chart-panel style="margin-top:18px"></section>`;

  const hoy = today();
  let members, payments, pend, checkins, rate;
  try {
    [members, payments, pend, checkins, rate] = await Promise.all([
      db.list(gp("members")),
      money ? db.list(gp("payments"), { where: [["fecha", ">=", addDays(hoy, -60)]] }) : Promise.resolve([]),
      can.charge() ? db.list(gp("payments"), { where: [["estado", "==", "pendiente"]] }) : Promise.resolve([]),
      db.list(gp("checkins"), { where: [["fecha", ">=", addDays(hoy, -13)]] }),
      getRate(),
    ]);
  } catch (e) { view.el.innerHTML = errorBox(e); return; }

  members.forEach((m) => (m._st = computeState(m)));
  const count = (st) => members.filter((m) => m._st === st).length;
  const approved = payments.filter((p) => p.estado === "aprobado");
  const month = hoy.slice(0, 7);
  const prevMonth = addDays(month + "-01", -1).slice(0, 7);
  const incMonth = approved.filter((p) => p.fecha.startsWith(month)).reduce((s, p) => s + (+p.montoUSD || 0), 0);
  const incPrev = approved.filter((p) => p.fecha.startsWith(prevMonth) && p.fecha.slice(8) <= hoy.slice(8)).reduce((s, p) => s + (+p.montoUSD || 0), 0);
  const incBs = approved.filter((p) => p.fecha.startsWith(month)).reduce((s, p) => s + (+p.montoBs || 0), 0);
  const debt = members.reduce((s, m) => s + (+m.deudaUSD || 0), 0);
  const ciToday = checkins.filter((c) => c.fecha === hoy && c.resultado === "permitido");
  const durMin = session.gym?.duracionVisitaMin || 90;
  const aforo = new Set(ciToday.filter((c) => Date.now() - c.ts < durMin * 60000).map((c) => c.memberId)).size;

  // Línea de hoy
  view.el.querySelector("[data-today]").innerHTML = `
    <span>${fmtLongToday()}</span><span class="sep"></span>
    <a href="#" data-rate>${icon("landmark", "i-sm")}Tasa BCV <strong class="tnum">${rate ? bs(rate.tasa) : "sin registrar"}</strong>${rate && !rate.esHoy ? `<span class="pill warn" style="height:22px">${icon("triangle-alert")}de ${fmtDate(rate.fecha, { year: false })}</span>` : ""}</a>
    ${can.charge() ? `<span class="sep"></span><a href="#/cobros">${icon("receipt", "i-sm")}<strong>${pend.length}</strong> ${pend.length === 1 ? "comprobante" : "comprobantes"} por aprobar</a>` : ""}
    ${money ? `<span class="sep"></span><a href="#/checkin">${icon("users", "i-sm")}Aforo ahora <strong>${aforo}</strong>${session.gym?.aforoMax ? `<span class="muted">/ ${session.gym.aforoMax}</span>` : ""}</a>` : ""}`;
  view.el.querySelector("[data-rate]").onclick = (e) => { e.preventDefault(); openRateDialog(() => render(view)); };

  // Tira de cifras
  const delta = incPrev > 0 ? Math.round(((incMonth - incPrev) / incPrev) * 100) : null;
  const L = view.el.querySelector("[data-ledger]");
  const first = money
    ? `<div><div class="k">${icon("wallet", "i-sm")}Ingresos de ${monthName(month)}</div><div class="v" data-n="${incMonth}" data-f="usd0">${usd0(0)}</div><div class="s">${bs(incBs)}${delta !== null ? ` · <span class="delta" style="color:${delta >= 0 ? "var(--ok)" : "var(--bad)"}">${icon(delta >= 0 ? "trending-up" : "trending-down", "i-sm")} ${Math.abs(delta)}%</span> vs. mismo día del mes pasado` : ""}</div></div>`
    : `<div><div class="k">${icon("scan-line", "i-sm")}Entradas de hoy</div><div class="v" data-n="${ciToday.length}">0</div><div class="s">Aforo ahora: ${aforo}</div></div>`;
  L.innerHTML = `${first}
    <a href="#/socios?estado=activo"><div class="k"><span class="dot" style="background:var(--ok)"></span>Activos</div><div class="v" data-n="${count("activo")}">0</div><div class="s">al día</div></a>
    <a href="#/socios?estado=por_vencer"><div class="k"><span class="dot" style="background:var(--warn)"></span>Por vencer</div><div class="v" data-n="${count("por_vencer")}">0</div><div class="s">en 3 días o menos</div></a>
    <a href="#/socios?estado=vencido"><div class="k"><span class="dot" style="background:var(--bad)"></span>Vencidos</div><div class="v" data-n="${count("vencido")}">0</div><div class="s">últimos 60 días</div></a>
    ${money
      ? `<a href="#/socios?deuda=1"><div class="k">${icon("hand-coins", "i-sm")}Deuda por cobrar</div><div class="v" data-n="${debt}" data-f="usd0">$0</div><div class="s">${members.filter((m) => +m.deudaUSD > 0).length} socios</div></a>`
      : `<a href="#/cobros"><div class="k">${icon("receipt", "i-sm")}Por aprobar</div><div class="v" data-n="${pend.length}">0</div><div class="s">comprobantes</div></a>`}`;
  L.querySelectorAll("[data-n]").forEach((el) => countUp(el, +el.dataset.n, el.dataset.f === "usd0" ? usd0 : (n) => String(Math.round(n))));

  // Gráfica
  renderChart(view.el.querySelector("[data-chart-panel]"), money, approved, checkins, hoy);

  // Composición de socios
  const order = ["activo", "por_vencer", "vencido", "congelado", "inactivo"];
  const colors = { activo: "var(--ok)", por_vencer: "var(--warn)", vencido: "var(--bad)", congelado: "var(--info)", inactivo: "var(--ink-4)", pendiente: "var(--accent)" };
  const total = members.length || 1;
  view.el.querySelector("[data-comp]").innerHTML = `
    <div class="compbar" role="img" aria-label="Distribución de socios por estado">${order.map((s) => count(s) ? `<span style="flex-grow:${count(s) / total};background:${colors[s]}"></span>` : "").join("")}</div>
    <div class="small muted">${members.length} socios · <a href="#/socios?estado=congelado">${count("congelado")} congelados</a> · <a href="#/socios?estado=inactivo">${count("inactivo")} inactivos</a></div>`;

  // Vencen pronto
  const soon = members.filter((m) => ["por_vencer", "vencido"].includes(m._st) && daysLeft(m) >= -7).sort((a, b) => daysLeft(a) - daysLeft(b));
  const exp = view.el.querySelector("[data-expiring]");
  exp.innerHTML = `<div class="panel-head"><h2 class="grow">Vencen pronto</h2><span class="muted small hide-m">próximos 3 días y vencidos esta semana</span></div>
    <div class="list" style="margin-top:10px">${soon.length ? soon.slice(0, 8).map((m) => {
      const d = daysLeft(m);
      const txt = d > 1 ? `Vence en ${d} días` : d === 1 ? "Vence mañana" : d === 0 ? "Vence hoy" : d === -1 ? "Venció ayer" : `Venció hace ${-d} días`;
      const tone = d < 0 ? "bad" : "warn";
      const fig = d > 1 ? `${d} días` : d === 1 ? "Mañana" : d === 0 ? "Hoy" : `−${-d} d`;
      return `<div class="list-row" data-open="${m.id}">${avatar(m)}<div class="grow"><div class="primary-text ellipsis">${esc(m.nombre)}</div><div class="secondary-text">${txt} · ${fmtDate(m.fechaVence, { year: false })}</div></div>
        <span class="fig ${tone}">${fig}</span>
        <button class="btn sm" data-wa="${m.id}" aria-label="Recordar por WhatsApp a ${esc(m.nombre)}">${icon("message-circle")}<span class="hide-m">Recordar</span></button></div>`;
    }).join("") : empty({ icon: "party-popper", title: "Nadie vence esta semana", text: "Cuando alguien esté por vencer aparecerá aquí con un botón para recordarle por WhatsApp." })}</div>`;
  exp.addEventListener("click", (e) => {
    const wa = e.target.closest("[data-wa]");
    if (wa) {
      e.stopPropagation();
      const m = members.find((x) => x.id === wa.dataset.wa);
      const textos = session.gym?.configAlertas?.textos || DEFAULT_ALERT_TEXTS;
      const d = daysLeft(m);
      const tpl = d > 0 ? textos.faltan3 : d === 0 ? textos.venceHoy : textos.vencido3;
      sendWhatsApp({ telefono: m.telefono, mensaje: fillTemplate(tpl, { nombre: m.nombre.split(" ")[0], gym: session.gym?.nombre, fecha: fmtDate(m.fechaVence), link: portalLink() }) });
      return;
    }
    const row = e.target.closest("[data-open]");
    if (row) view.go(`socios/${row.dataset.open}`);
  });

  // Últimas entradas
  const names = Object.fromEntries(members.map((m) => [m.id, m]));
  const recent = checkins.filter((c) => c.fecha === hoy).sort((a, b) => b.ts - a.ts).slice(0, 7);
  view.el.querySelector("[data-recent]").innerHTML = `<div class="panel-head"><h2 class="grow">Entradas de hoy</h2><a class="btn ghost sm" href="#/checkin">${icon("scan-line", "i-sm")}Abrir check-in</a></div>
    <div class="list" style="margin-top:10px">${recent.length ? recent.map((c) => {
      const m = names[c.memberId] || { nombre: c.memberNombre };
      const tone = c.tono || (c.resultado === "permitido" ? "ok" : "bad");
      return `<div class="list-row" data-open="${c.memberId}">${avatar(m)}<div class="grow"><div class="primary-text ellipsis">${esc(m.nombre)}</div>${tone !== "ok" ? `<div class="secondary-text">${esc(c.motivo || "")}</div>` : ""}</div>
        ${tone !== "ok" ? `<span class="pill ${tone}">${icon(tone === "warn" ? "clock-alert" : "circle-x")}${c.resultado === "permitido" ? "Con aviso" : "No pasó"}</span>` : `<span style="color:var(--ok);display:inline-flex" title="Pasó">${icon("circle-check", "i-sm")}</span>`}<span class="tnum small" style="font-weight:650;min-width:70px;text-align:right">${fmtTime(c.ts)}</span></div>`;
    }).join("") : empty({ icon: "door-open", title: "Aún no entra nadie hoy", text: "Las entradas aparecerán aquí en cuanto escanees el primer QR." })}</div>`;
  view.el.querySelector("[data-recent]").addEventListener("click", (e) => { const r = e.target.closest("[data-open]"); if (r) view.go(`socios/${r.dataset.open}`); });
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Caracas", hour: "2-digit", hour12: false }).format(new Date()));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}
function monthName(ym) {
  return ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][Number(ym.slice(5)) - 1];
}
export function portalLink() {
  return `${location.origin}${location.pathname}#/login`;
}

async function renderChart(panel, money, approved, checkins, hoy) {
  const days = money ? 30 : 14;
  const labels = [], values = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(hoy, -i);
    labels.push(d);
    values.push(money
      ? approved.filter((p) => p.fecha === d).reduce((s, p) => s + (+p.montoUSD || 0), 0)
      : checkins.filter((c) => c.fecha === d && c.resultado === "permitido").length);
  }
  const totalV = values.reduce((a, b) => a + b, 0);
  panel.innerHTML = `<div class="panel-head"><h2 class="grow">${money ? "Ingresos por día" : "Entradas por día"}</h2><span class="muted tnum">${money ? `${usd(totalV)} en 30 días` : `${totalV} en 14 días`}</span></div>
    <div class="chart-box"><canvas aria-label="${money ? "Ingresos por día en dólares, últimos 30 días" : "Entradas por día, últimos 14 días"}" role="img"></canvas></div>`;
  try { await loadScript("vendor/chart.umd.js"); } catch { panel.querySelector(".chart-box").innerHTML = `<p class="muted small" style="padding:20px">No se pudo cargar la gráfica.</p>`; return; }
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue("--accent").trim();
  const ink3 = css.getPropertyValue("--ink-3").trim();
  const line = css.getPropertyValue("--line").trim();
  const Chart = window.Chart;
  Chart.defaults.font.family = "Inter, system-ui, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = ink3;
  new Chart(panel.querySelector("canvas"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: labels.map((d) => (d === hoy ? accent : accent + "8c")),
        hoverBackgroundColor: accent,
        borderRadius: 5, borderSkipped: false, maxBarThickness: 22,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 700, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#262a2f", borderColor: "#353a41", borderWidth: 1, padding: 10, displayColors: false,
          titleColor: "#f1efe9", bodyColor: "#bdbab2",
          callbacks: { title: (i) => `${fmtDate(i[0].label)}`, label: (i) => (money ? usd(i.raw) : `${i.raw} entradas`) },
        },
      },
      scales: {
        x: { grid: { display: false }, border: { color: line }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, callback: function (v) { return fmtDate(this.getLabelForValue(v), { year: false }); } } },
        y: { beginAtZero: true, grid: { color: line + "88" }, border: { display: false }, ticks: { maxTicksLimit: 5, callback: (v) => (money ? "$" + v : v) } },
      },
    },
  });
}

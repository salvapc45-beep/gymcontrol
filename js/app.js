// =====================================================================
// GymControl — arranque, enrutador y estructura (menú lateral / barra inferior)
// =====================================================================
import { DEMO } from "./config.js";
import { db } from "./core/backend.js";
import { session, loadProfile, can, gp, leaveGym } from "./core/session.js";
import { icon, toast, modal, confirmDialog } from "./core/ui.js";
import { esc, initials, $, h } from "./core/util.js";
import { ROLES } from "./core/domain.js";

// ---------- Rutas ----------
// Cada módulo exporta render(view, params) y puede devolver una función de limpieza.
const ROUTES = {
  login: { public: true, load: () => import("./modules/login.js"), bare: true },
  registro: { public: true, load: () => import("./modules/register.js"), bare: true },
  activar: { public: true, load: () => import("./modules/activate.js"), bare: true },
  inicio: { roles: ["owner", "reception", "trainer", "superadmin"], load: () => import("./modules/home.js"), title: "Inicio" },
  socios: { roles: ["owner", "reception", "trainer", "superadmin"], load: () => import("./modules/members.js"), title: "Socios" },
  cobros: { roles: ["owner", "reception", "superadmin"], load: () => import("./modules/payments.js"), title: "Cobros" },
  checkin: { roles: ["owner", "reception", "superadmin"], load: () => import("./modules/checkin.js"), title: "Check-in" },
  planes: { roles: ["owner", "reception", "superadmin"], load: () => import("./modules/plans.js"), title: "Planes" },
  config: { roles: ["owner", "superadmin"], load: () => import("./modules/settings.js"), title: "Configuración" },
  plataforma: { roles: ["superadmin"], load: () => import("./modules/superadmin.js"), title: "Plataforma", noGym: true },
  portal: { roles: ["member"], load: () => import("./modules/portal/portal.js"), bare: true },
  // Fases siguientes (estructura preparada, sin implementar):
  // clases, entrenadores, rutinas, tienda, alertas, reportes, caja
};

// Menú por rol
const NAV = [
  { id: "inicio", label: "Inicio", icon: "house" },
  { id: "socios", label: "Socios", icon: "users" },
  { id: "cobros", label: "Cobros", icon: "wallet", badge: "pendientes" },
  { id: "checkin", label: "Check-in", icon: "scan-line" },
  { id: "planes", label: "Planes", icon: "tag" },
  { id: "config", label: "Configuración", icon: "settings" },
];

const app = $("#app");
let cleanup = null;
let unwatchPending = null;
let pendingCount = 0;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, qs] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || "", params: parts.slice(1), query: new URLSearchParams(qs || "") };
}

export function go(path, { replace = false } = {}) {
  const target = "#/" + path.replace(/^#?\/?/, "");
  if (replace) history.replaceState(null, "", target);
  else if (location.hash !== target) { location.hash = target; return; }
  route();
}

function homeFor(role) {
  if (role === "member") return "portal";
  if (role === "superadmin" && !session.gymId) return "plataforma";
  return "inicio";
}

// ---------- Enrutador ----------
async function route() {
  const { name, params, query } = parseHash();
  let r = ROUTES[name];

  if (!r) return go(session.user ? homeFor(session.role) : "login", { replace: true });
  if (!r.public && !session.user) return go("login", { replace: true });
  // Recién registrado (o activando portal): aún sin perfil aprobado
  if (r.public && name !== "login" && session.user && !session.role) return renderOrphan();
  if (name === "login" && session.user && session.role) return go(homeFor(session.role), { replace: true });
  if (!r.public) {
    if (!session.role) return renderOrphan();
    if (!r.roles.includes(session.role)) return go(homeFor(session.role), { replace: true });
    if (session.role === "superadmin" && !r.noGym && !session.gymId) return go("plataforma", { replace: true });
    if (session.gym?.estadoSuscripcion === "suspendido" && session.role !== "superadmin") return renderSuspended();
  }

  const swap = async () => {
    if (typeof cleanup === "function") { try { cleanup(); } catch {} }
    cleanup = null;
    let mod;
    try { mod = await r.load(); }
    catch (e) { console.error(e); toast("No se pudo abrir esta sección. Revisa tu conexión.", "bad"); return; }

    let container;
    if (r.bare) {
      app.innerHTML = demoStrip();
      container = h(`<div></div>`);
      app.appendChild(container);
      wireDemoStrip();
    } else {
      container = ensureShell(name, r);
    }
    const view = makeView(container, r);
    try { cleanup = await mod.render(view, params, query); }
    catch (e) { console.error(e); container.innerHTML = `<div class="page">${(await import("./core/ui.js")).errorBox(e)}</div>`; }
    window.scrollTo({ top: 0 });
  };

  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches && app.dataset.ready) {
    document.startViewTransition(swap);
  } else await swap();
  app.dataset.ready = "1";
}

function makeView(container, r) {
  return {
    el: container,
    setTitle(t) { const el = $(".topbar .title"); if (el) el.textContent = t; document.title = `${t} · ${session.gym?.nombre || "GymControl"}`; },
    setActions(html) { const el = $(".topbar .actions"); if (el) { el.innerHTML = html; } return el; },
    go,
    refreshBadges,
  };
}

// ---------- Estructura con menú ----------
function gymLogo(gym) {
  return `<span class="gym-logo">${gym?.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym?.nombre || "GC"))}</span>`;
}

function navItems() {
  return NAV.filter((n) => ROUTES[n.id].roles.includes(session.role));
}

function ensureShell(active, r) {
  let shell = $(".shell", app);
  if (!shell) {
    const items = navItems();
    const gym = session.gym;
    const isSA = session.role === "superadmin";
    app.innerHTML = `${demoStrip()}
      ${isSA && session.gymId ? `<div class="demo-strip" style="background:var(--surface)">${icon("shield", "i-sm")} Estás viendo <b style="color:var(--ink)">${esc(gym?.nombre)}</b> como superadmin <button data-leave-gym>Volver a la plataforma</button></div>` : ""}
      <div class="shell">
        <aside class="rail" aria-label="Menú principal">
          ${isSA && !session.gymId
            ? `<div class="rail-gym"><span class="brandmark">${brandSvg()}<span>Gym<b>Control</b></span></span></div>`
            : `<div class="rail-gym">${gymLogo(gym)}<div class="grow"><div class="name ellipsis">${esc(gym?.nombre || "")}</div><div class="role">${ROLES[session.role]}</div></div></div>`}
          <nav class="nav">
            ${isSA && !session.gymId ? `<a href="#/plataforma" data-nav="plataforma">${icon("building-2")}Gimnasios</a>` : items.map((n) => `<a href="#/${n.id}" data-nav="${n.id}">${icon(n.icon)}<span>${n.label}</span>${n.badge ? `<span class="badge" data-badge="${n.badge}" hidden>0</span>` : ""}</a>`).join("")}
          </nav>
          <div class="rail-foot">
            <div class="user-chip"><span class="avatar">${esc(initials(session.nombre))}</span><div class="grow"><div class="ellipsis" style="font-weight:600;font-size:14px">${esc(session.nombre)}</div><div class="xs muted ellipsis">${esc(session.user?.email || "")}</div></div></div>
            <button class="btn ghost block" style="justify-content:flex-start" data-logout>${icon("log-out")}Cerrar sesión</button>
          </div>
        </aside>
        <div class="main">
          <header class="topbar">
            ${isSA && !session.gymId ? "" : gymLogo(gym)}
            <div class="title grow ellipsis"></div>
            <div class="actions row"></div>
          </header>
          <main id="view"></main>
        </div>
      </div>
      ${mobileBar(items)}`;
    wireShell();
    startPendingWatch();
  }
  // Marca la sección activa
  document.querySelectorAll("[data-nav]").forEach((a) => { if (a.dataset.nav === active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  const more = $("[data-more]");
  if (more) { if (["planes", "config"].includes(active)) more.setAttribute("aria-current", "page"); else more.removeAttribute("aria-current"); }
  const view = $("#view");
  view.innerHTML = "";
  const page = h(`<div class="page view-enter"></div>`);
  view.appendChild(page);
  const t = $(".topbar .title"); if (t) t.textContent = r.title || "";
  $(".topbar .actions").innerHTML = "";
  return page;
}

function mobileBar(items) {
  if (session.role === "superadmin" && !session.gymId) {
    return `<nav class="bottombar" style="grid-template-columns:1fr 1fr"><a href="#/plataforma" data-nav="plataforma">${icon("building-2")}Gimnasios</a><a href="#" data-logout>${icon("log-out")}Salir</a></nav>`;
  }
  const has = (id) => items.some((i) => i.id === id);
  const cell = (id, label, ic, badge) => has(id) ? `<a href="#/${id}" data-nav="${id}">${icon(ic)}${label}${badge ? `<span class="badge" data-badge="${badge}" hidden>0</span>` : ""}</a>` : `<span></span>`;
  return `<nav class="bottombar" aria-label="Menú">
    ${cell("inicio", "Inicio", "house")}
    ${cell("socios", "Socios", "users")}
    ${has("checkin") ? `<a href="#/checkin" class="fab" data-nav="checkin" aria-label="Check-in"><span class="fab-btn">${icon("scan-line")}</span></a>` : "<span></span>"}
    ${cell("cobros", "Cobros", "wallet", "pendientes")}
    <a href="#" data-more>${icon("menu")}Más</a>
  </nav>`;
}

function wireShell() {
  app.addEventListener("click", async (e) => {
    if (e.target.closest("[data-logout]")) {
      e.preventDefault();
      const ok = await confirmDialog({ title: "Cerrar sesión", text: "¿Quieres salir de GymControl en este dispositivo?", ok: "Cerrar sesión" });
      if (ok) logout();
    }
    if (e.target.closest("[data-leave-gym]")) { leaveGym(); teardownShell(); go("plataforma"); }
    if (e.target.closest("[data-more]")) { e.preventDefault(); openMoreSheet(); }
  });
}

function openMoreSheet() {
  const items = navItems().filter((n) => ["planes", "config"].includes(n.id));
  const m = modal({
    title: "Más opciones",
    body: `<div class="list" style="margin:-20px">
      ${items.map((n) => `<a class="list-row" href="#/${n.id}" data-close>${icon(n.icon)}<span class="primary-text">${n.label}</span>${icon("chevron-right", "i-sm muted")}</a>`).join("")}
      <div class="list-row" style="cursor:default"><span class="avatar">${esc(initials(session.nombre))}</span><div class="grow"><div class="primary-text">${esc(session.nombre)}</div><div class="secondary-text">${ROLES[session.role]} · ${esc(session.user?.email || "")}</div></div></div>
      <a class="list-row" href="#" data-logout-sheet style="color:#ff7375">${icon("log-out")}<span class="primary-text">Cerrar sesión</span></a>
    </div>`,
  });
  m.el.querySelector("[data-logout-sheet]").addEventListener("click", async (e) => { e.preventDefault(); m.close(); logout(); });
}

function teardownShell() {
  unwatchPending?.(); unwatchPending = null;
  $(".shell", app)?.remove();
}

// Contador de comprobantes por aprobar (en el menú)
function startPendingWatch() {
  unwatchPending?.();
  if (!can.charge() || !session.gymId) return;
  unwatchPending = db.watch(gp("payments"), { where: [["estado", "==", "pendiente"]] }, (rows) => { pendingCount = rows.length; refreshBadges(); });
}
function refreshBadges() {
  document.querySelectorAll('[data-badge="pendientes"]').forEach((b) => { b.textContent = pendingCount; b.hidden = pendingCount === 0; });
}

async function logout() {
  teardownShell();
  sessionStorage.removeItem("gc_sa_gym");
  await db.auth.signOut();
  toast("Sesión cerrada", "info");
}

// ---------- Pantallas especiales ----------
function renderOrphan() {
  teardownShell();
  const just = sessionStorage.getItem("gc_just_registered");
  if (just && !session.blocked) {
    app.innerHTML = `${demoStrip()}<div class="public"><div class="success-burst" style="padding-top:80px">
      <div class="glyph">${icon("check", "i-lg")}</div><h1 style="font-size:28px">¡Registro enviado!</h1>
      <p class="muted" style="max-width:40ch">Recepción de ${esc(just)} revisará tus datos. Cuando te aprueben y pagues tu plan, aquí verás tu código QR para entrar.</p>
      <button class="btn" data-out>${icon("log-out")}Salir</button></div></div>`;
    wireDemoStrip();
    app.querySelector("[data-out]").onclick = () => { sessionStorage.removeItem("gc_just_registered"); logout(); };
    return;
  }
  app.innerHTML = `${demoStrip()}<div class="public"><div class="empty" style="padding-top:80px">
    <div class="glyph">${icon(session.blocked ? "lock" : "hourglass", "i-lg")}</div>
    <h3>${session.blocked ? "Acceso desactivado" : "Tu cuenta está en revisión"}</h3>
    <p>${session.blocked || "Recepción todavía no aprueba tu registro. Cuando lo haga, aquí verás tu código QR y tu plan."}</p>
    <button class="btn" data-out>${icon("log-out")}Cerrar sesión</button></div></div>`;
  wireDemoStrip();
  app.querySelector("[data-out]").onclick = logout;
}
function renderSuspended() {
  teardownShell();
  app.innerHTML = `<div class="public"><div class="empty" style="padding-top:80px">
    <div class="glyph" style="color:var(--bad)">${icon("lock", "i-lg")}</div>
    <h3>Sistema suspendido</h3><p>El acceso de ${esc(session.gym?.nombre || "este gimnasio")} a GymControl está suspendido. Contacta al administrador de la plataforma.</p>
    <button class="btn" data-out>${icon("log-out")}Cerrar sesión</button></div></div>`;
  app.querySelector("[data-out]").onclick = logout;
}

// ---------- Modo demo ----------
function demoStrip() {
  if (!DEMO) return "";
  return `<div class="demo-strip">${icon("flask-conical", "i-sm")}<span><b>Modo demostración</b> · datos ficticios guardados solo en este navegador</span><button data-demo-reset>Reiniciar datos</button></div>`;
}
function wireDemoStrip() {
  app.querySelector("[data-demo-reset]")?.addEventListener("click", resetDemo);
}
app.addEventListener("click", (e) => { if (e.target.closest("[data-demo-reset]") && $(".shell", app)) resetDemo(); });
async function resetDemo() {
  const ok = await confirmDialog({ title: "Reiniciar datos de prueba", text: "Se borra todo lo que hiciste en el modo demo y se vuelven a crear el gimnasio, los planes y los 30 socios de ejemplo.", ok: "Reiniciar", danger: true });
  if (!ok) return;
  db.reset();
  location.hash = "#/login";
  location.reload();
}

export function brandSvg() {
  return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="9" fill="var(--accent)"/><path d="M9 12v8M12 10v12M20 10v12M23 12v8M12 16h8" stroke="var(--accent-ink)" stroke-width="2.6" stroke-linecap="round"/></svg>`;
}

// ---------- Arranque ----------
async function boot() {
  if (DEMO && db.isEmpty()) {
    const { seedDemo } = await import("./seed.js");
    await seedDemo();
  }
  let first = true;
  db.auth.onChange(async (user) => {
    try { await loadProfile(user); }
    catch (e) { console.error(e); toast("No pudimos cargar tu perfil. Revisa tu conexión.", "bad"); }
    if (!user) { teardownShell(); }
    else if (!first) teardownShell();
    const { name } = parseHash();
    if (user && (name === "login" || !name)) go(homeFor(session.role), { replace: true });
    else if (!user && !ROUTES[name]?.public) go("login", { replace: true });
    else await route();
    if (first) { first = false; $("#boot")?.classList.add("out"); setTimeout(() => $("#boot")?.remove(), 500); }
  });
  window.addEventListener("hashchange", route);
}

boot();

// PWA: service worker (solo en https o localhost)
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

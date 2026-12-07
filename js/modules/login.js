// =====================================================================
// Inicio de sesión (todos los roles)
// =====================================================================
import { DEMO } from "../config.js";
import { db } from "../core/backend.js";
import { icon, toast, friendlyError, busy, modal } from "../core/ui.js";
import { isEmail, esc } from "../core/util.js";
import { brandSvg } from "../app.js";

const DEMO_USERS = [
  { email: "dueno@titan.demo", label: "Dueño", sub: "Todo el gimnasio", ic: "crown" },
  { email: "recepcion@titan.demo", label: "Recepción", sub: "Cobros y check-in", ic: "concierge-bell" },
  { email: "socio@titan.demo", label: "Socio", sub: "Portal con QR", ic: "smartphone" },
  { email: "superadmin@gymcontrol.demo", label: "Superadmin", sub: "Plataforma", ic: "shield" },
];

export async function render(view) {
  document.title = "Entrar · GymControl";
  view.el.innerHTML = `
  <div class="auth">
    <section class="auth-art">
      <span class="brandmark">${brandSvg()}<span>Gym<b>Control</b></span></span>
      <div>
        <h1>Quién entra, quién debe y quién vence. <em>De un vistazo.</em></h1>
        <p>Socios, cobros en dólares y bolívares a tasa BCV, comprobantes de pago móvil y Zelle, y acceso con QR. Hecho para gimnasios de Venezuela.</p>
        <div class="list panel" style="margin-top:28px;max-width:440px" aria-label="Ejemplo de check-ins">
          ${feedRow("Daniela Rojas", "Al día · vence en 18 días", "ok", "circle-check", "6:42 a. m.")}
          ${feedRow("Luis Mendoza", "Vence en 2 días · debe $5", "warn", "clock-alert", "6:45 a. m.")}
          ${feedRow("Carlos Pérez", "Vencido hace 6 días", "bad", "circle-x", "6:51 a. m.")}
        </div>
        <p class="xs muted" style="margin-top:10px">Ejemplo con datos ficticios</p>
      </div>
      <div class="xs muted">© ${new Date().getFullYear()} GymControl · Maracay, Venezuela</div>
    </section>
    <section class="auth-form">
      <form novalidate>
        <div>
          <h2>Entrar</h2>
          <p class="muted" style="margin-top:6px">Usa el correo que te dio tu gimnasio.</p>
        </div>
        ${DEMO ? `
          <div class="stack-sm">
            <span class="label">Probar como</span>
            <div class="demo-accounts">${DEMO_USERS.map((u) => `<button type="button" data-demo="${u.email}">${icon(u.ic)}<span><strong>${u.label}</strong><small>${u.sub}</small></span></button>`).join("")}</div>
          </div>
          <div class="or">o con correo</div>` : ""}
        <div class="field">
          <label for="lg-email">Correo</label>
          <div class="input-group">${icon("mail")}<input id="lg-email" class="input" type="email" autocomplete="username" inputmode="email" placeholder="tucorreo@gmail.com" required></div>
        </div>
        <div class="field">
          <label for="lg-pw">Contraseña</label>
          <div class="input-group">${icon("lock")}<input id="lg-pw" class="input" type="password" autocomplete="current-password" placeholder="••••••••" required style="padding-right:48px">
            <button type="button" class="btn ghost icon sm" data-eye style="position:absolute;right:5px" aria-label="Mostrar contraseña">${icon("eye")}</button></div>
        </div>
        <div class="err field" hidden data-err></div>
        <button class="btn primary lg block" type="submit">Entrar ${icon("arrow-right")}</button>
        <button type="button" class="btn ghost" data-forgot>¿Olvidaste tu contraseña?</button>
        ${DEMO ? `<p class="xs muted" style="text-align:center">Contraseña de todas las cuentas demo: <span class="mono">demo1234</span></p>` : `<a class="btn ghost" href="?demo=1#/login">${icon("flask-conical")}Ver demostración con datos de prueba</a>`}
      </form>
    </section>
  </div>`;

  const form = view.el.querySelector("form");
  const email = form.querySelector("#lg-email");
  const pw = form.querySelector("#lg-pw");
  const err = form.querySelector("[data-err]");
  const showErr = (m) => { err.innerHTML = `${icon("circle-alert")}<span>${esc(m)}</span>`; err.hidden = !m; };

  form.querySelector("[data-eye]").onclick = (e) => {
    const show = pw.type === "password";
    pw.type = show ? "text" : "password";
    e.currentTarget.innerHTML = icon(show ? "eye-off" : "eye");
    e.currentTarget.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    showErr("");
    email.removeAttribute("aria-invalid"); pw.removeAttribute("aria-invalid");
    if (!isEmail(email.value)) { email.setAttribute("aria-invalid", "true"); email.focus(); return showErr("Escribe un correo válido."); }
    if (pw.value.length < 6) { pw.setAttribute("aria-invalid", "true"); pw.focus(); return showErr("La contraseña tiene al menos 6 caracteres."); }
    await busy(form.querySelector("[type=submit]"), async () => {
      try { await db.auth.signIn(email.value.trim(), pw.value); }
      catch (ex) { showErr(friendlyError(ex)); }
    });
  });

  form.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", async () => {
    email.value = b.dataset.demo; pw.value = "demo1234";
    form.requestSubmit();
  }));

  form.querySelector("[data-forgot]").onclick = () => {
    const m = modal({
      title: "Recuperar contraseña", size: "narrow",
      body: `<div class="stack"><p class="muted">Te enviaremos un enlace a tu correo para crear una nueva contraseña.</p>
        <div class="field"><label for="rp-email">Correo</label><input id="rp-email" class="input" type="email" value="${esc(email.value)}"></div></div>`,
      foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-send>Enviar enlace</button>`,
    });
    m.el.querySelector("[data-send]").onclick = (ev) => busy(ev.currentTarget, async () => {
      const v = m.el.querySelector("#rp-email").value.trim();
      if (!isEmail(v)) return toast("Escribe un correo válido.", "warn");
      try { await db.auth.resetPassword(v); toast(DEMO ? "En modo demo no se envían correos." : "Listo. Revisa tu correo (y la carpeta de spam).", "ok"); m.close(); }
      catch (ex) { toast(friendlyError(ex), "bad"); }
    });
  };
}

function feedRow(name, why, tone, ic, time) {
  return `<div class="list-row" style="cursor:default">
    <span class="avatar">${name.split(" ").map((w) => w[0]).join("")}</span>
    <div class="grow"><div class="primary-text">${name}</div><div class="secondary-text">${why}</div></div>
    <div class="end"><span class="pill ${tone}">${icon(ic)}${tone === "ok" ? "Pasa" : tone === "warn" ? "Pasa con aviso" : "No pasa"}</span><span class="xs muted">${time}</span></div>
  </div>`;
}

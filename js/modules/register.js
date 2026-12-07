// =====================================================================
// Auto-registro público por link o QR: la persona llena su ficha,
// acepta el reglamento y crea su cuenta. Recepción aprueba después.
// =====================================================================
import { db } from "../core/backend.js";
import { applyTheme } from "../core/session.js";
import { icon, toast, busy, compressImage, friendlyError, empty } from "../core/ui.js";
import { esc, initials, today, normCedula, normTelefono, isEmail } from "../core/util.js";
import { DEFAULT_RULES } from "../core/domain.js";

export async function render(view, [gymId]) {
  const gym = gymId ? await db.get(`gyms/${gymId}`).catch(() => null) : null;
  if (!gym || gym.estadoSuscripcion === "suspendido") {
    view.el.innerHTML = `<div class="public">${empty({ icon: "link-2-off", title: "Este link de registro no funciona", text: "Pide en la recepción del gimnasio el link o QR actualizado." })}</div>`;
    return;
  }
  applyTheme(gym);
  document.title = `Registro · ${gym.nombre}`;
  let foto = null;

  view.el.innerHTML = `<div class="public">
    <div class="public-head"><span class="gym-logo" style="width:56px;height:56px;border-radius:16px;font-size:20px">${gym.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym.nombre))}</span>
      <div><h1 style="font-size:24px">Regístrate en ${esc(gym.nombre)}</h1><p class="muted small" style="margin-top:4px">Llena tus datos. Recepción revisa tu registro y activa tu plan cuando pagues.</p></div></div>
    <form class="panel pad stack" novalidate>
      <div class="row" style="gap:16px"><label class="drop" style="width:88px;height:88px;min-height:0;border-radius:50%;padding:0">${icon("camera", "i-lg")}<input type="file" accept="image/*" capture="user" data-photo></label>
        <div class="small muted">Una foto tuya (opcional). Ayuda a que te reconozcan en la entrada.</div></div>
      <div class="grid-2">
        <div class="field span-2"><label for="r-n">Nombre y apellido</label><input id="r-n" class="input" autocomplete="name"></div>
        <div class="field"><label for="r-c">Cédula</label><input id="r-c" class="input" inputmode="numeric" placeholder="V-12345678"></div>
        <div class="field"><label for="r-t">Teléfono (WhatsApp)</label><input id="r-t" class="input" inputmode="tel" autocomplete="tel" placeholder="0414-1234567"></div>
        <div class="field"><label for="r-b">Fecha de nacimiento</label><input id="r-b" class="input" type="date" max="${today()}"></div>
        <div class="field"><label for="r-o">Objetivo</label><select id="r-o" class="select">${["Bajar de peso", "Ganar masa muscular", "Salud y bienestar", "Preparación física", "Tonificar", "Rehabilitación"].map((o) => `<option>${o}</option>`).join("")}</select></div>
        <div class="field"><label for="r-en">Contacto de emergencia</label><input id="r-en" class="input" placeholder="Nombre"></div>
        <div class="field"><label for="r-et">Teléfono de emergencia</label><input id="r-et" class="input" inputmode="tel"></div>
        <div class="field span-2"><label for="r-m">Lesiones o condiciones médicas</label><input id="r-m" class="input" placeholder="Si no tienes, déjalo vacío"></div>
      </div>
      <p class="section-title">Tu cuenta para el portal</p>
      <div class="grid-2">
        <div class="field"><label for="r-e">Correo</label><input id="r-e" class="input" type="email" autocomplete="email"></div>
        <div class="field"><label for="r-p">Contraseña</label><input id="r-p" class="input" type="password" autocomplete="new-password" placeholder="Mínimo 6 caracteres"></div>
      </div>
      <div class="field"><span class="label">Reglamento</span><div class="rules-box">${esc(gym.reglamento || DEFAULT_RULES)}</div></div>
      <label class="check"><input type="checkbox" data-rules> Leí y acepto el reglamento de ${esc(gym.nombre)}</label>
      <button class="btn primary lg block" type="submit">Enviar registro ${icon("arrow-right")}</button>
      <p class="xs muted" style="text-align:center">¿Ya tienes cuenta? <a href="#/login">Entra aquí</a></p>
    </form></div>`;

  const f = view.el.querySelector("form");
  f.querySelector("[data-photo]").onchange = async (e) => {
    try { foto = await compressImage(e.target.files[0], { maxSide: 360, square: true, quality: 0.8 }); e.target.closest(".drop").firstChild.replaceWith(Object.assign(document.createElement("img"), { src: foto, style: "width:100%;height:100%;object-fit:cover;max-height:none;border-radius:50%" })); }
    catch (ex) { toast(ex.message, "bad"); }
  };
  const v = (id) => f.querySelector(id).value.trim();
  const bad = (id, msg) => { const el = f.querySelector(id); el.setAttribute("aria-invalid", "true"); el.focus(); toast(msg, "warn"); };

  f.addEventListener("submit", (e) => {
    e.preventDefault();
    f.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    const nombre = v("#r-n").replace(/\s+/g, " ");
    if (nombre.split(" ").length < 2) return bad("#r-n", "Escribe tu nombre y apellido.");
    const cedula = normCedula(v("#r-c")); if (!cedula) return bad("#r-c", "La cédula no es válida.");
    const telefono = normTelefono(v("#r-t")); if (!telefono) return bad("#r-t", "Escribe un teléfono venezolano válido (0414-1234567).");
    const correo = v("#r-e").toLowerCase(); if (!isEmail(correo)) return bad("#r-e", "El correo no es válido.");
    if (v("#r-p").length < 6) return bad("#r-p", "La contraseña debe tener al menos 6 caracteres.");
    if (!f.querySelector("[data-rules]").checked) return toast("Debes aceptar el reglamento.", "warn");
    busy(e.submitter, async () => {
      try {
        sessionStorage.setItem("gc_just_registered", gym.nombre);
        const user = await db.auth.signUp(correo, v("#r-p"));
        await db.set(`gyms/${gymId}/signupRequests/${user.uid}`, {
          nombre, cedula, telefono, correo, nacimiento: v("#r-b") || null, objetivo: v("#r-o"),
          contactoEmergencia: { nombre: v("#r-en"), telefono: normTelefono(v("#r-et")) || v("#r-et") },
          notasMedicas: v("#r-m"), fotoURL: foto, aceptoReglamento: true, uid: user.uid, estado: "pendiente", ts: Date.now(),
        });
      } catch (ex) { sessionStorage.removeItem("gc_just_registered"); toast(friendlyError(ex), "bad"); }
    });
  });
}

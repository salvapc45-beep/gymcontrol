// =====================================================================
// Activar portal del socio con una invitación (link de un solo uso)
// =====================================================================
import { db } from "../core/backend.js";
import { applyTheme } from "../core/session.js";
import { icon, toast, busy, friendlyError, empty } from "../core/ui.js";
import { esc, initials, today, isEmail } from "../core/util.js";

export async function render(view, [gymId, memberId, token]) {
  const [gym, inv] = await Promise.all([
    db.get(`gyms/${gymId}`).catch(() => null),
    db.get(`gyms/${gymId}/memberInvites/${token}`).catch(() => null),
  ]);
  const valid = gym && inv && inv.memberId === memberId && !inv.usado && (!inv.expira || inv.expira >= today());
  if (!valid) {
    view.el.innerHTML = `<div class="public">${empty({ icon: "link-2-off", title: inv?.usado ? "Esta invitación ya se usó" : "Invitación no válida o vencida", text: inv?.usado ? "Entra con tu correo y contraseña." : "Pide en recepción que te envíen una invitación nueva.", action: `<a class="btn" href="#/login">Ir a entrar</a>` })}</div>`;
    return;
  }
  applyTheme(gym);
  view.el.innerHTML = `<div class="public" style="max-width:460px">
    <div class="public-head"><span class="gym-logo" style="width:56px;height:56px;border-radius:16px;font-size:20px">${gym.logo ? `<img src="${esc(gym.logo)}" alt="">` : esc(initials(gym.nombre))}</span>
      <div><h1 style="font-size:24px">Activa tu portal</h1><p class="muted small" style="margin-top:4px">${esc(gym.nombre)}${inv.memberNombre ? ` · ${esc(inv.memberNombre)}` : ""}</p></div></div>
    <form class="panel pad stack" novalidate>
      <p class="small muted">Crea tu contraseña para ver tu QR de entrada, tu plan y reportar pagos desde el celular.</p>
      <div class="field"><label for="a-e">Correo</label><input id="a-e" class="input" type="email" autocomplete="email" value="${esc(inv.correo || "")}"></div>
      <div class="field"><label for="a-p">Contraseña</label><input id="a-p" class="input" type="password" autocomplete="new-password" placeholder="Mínimo 6 caracteres"></div>
      <div class="field"><label for="a-p2">Repite la contraseña</label><input id="a-p2" class="input" type="password" autocomplete="new-password"></div>
      <button class="btn primary lg block" type="submit">Activar mi portal ${icon("arrow-right")}</button>
    </form></div>`;
  const f = view.el.querySelector("form");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = f.querySelector("#a-e").value.trim().toLowerCase(), p1 = f.querySelector("#a-p").value, p2 = f.querySelector("#a-p2").value;
    if (!isEmail(email)) return toast("El correo no es válido.", "warn");
    if (p1.length < 6) return toast("La contraseña debe tener al menos 6 caracteres.", "warn");
    if (p1 !== p2) return toast("Las contraseñas no coinciden.", "warn");
    busy(e.submitter, async () => {
      try {
        const user = await db.auth.signUp(email, p1);
        await db.batch([
          { op: "set", path: `userIndex/${user.uid}`, data: { gymId, role: "member", memberId, inviteToken: token, nombre: inv.memberNombre || "", email } },
          { op: "update", path: `gyms/${gymId}/memberInvites/${token}`, data: { usado: true, usadoPor: user.uid, usadoTs: Date.now() } },
          { op: "update", path: `gyms/${gymId}/members/${memberId}`, data: { uid: user.uid } },
        ]);
        // Recargar el perfil con el índice ya creado
        location.hash = "#/portal";
        location.reload();
      } catch (ex) { toast(friendlyError(ex), "bad"); }
    });
  });
}

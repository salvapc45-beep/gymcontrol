// =====================================================================
// Componentes de interfaz: iconos, toasts, modales, confirmaciones,
// estados vacíos, pills de estado, compresión de imágenes.
// =====================================================================
import { ICONS } from "./icons.js";
import { esc, h, initials } from "./util.js";
import { STATES, PAY_STATES } from "./domain.js";

/** SVG de un icono Lucide (subconjunto empaquetado en icons.js) */
export function icon(name, cls = "") {
  const body = ICONS[name];
  if (!body) { console.warn("Icono faltante:", name); return ""; }
  return `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function avatar(person, size = "") {
  const url = person?.fotoURL;
  return `<span class="avatar ${size}">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : esc(initials(person?.nombre))}</span>`;
}

export function statePill(estado) {
  const s = STATES[estado] || STATES.inactivo;
  return `<span class="pill ${s.tone}">${icon(s.icon)}${s.label}</span>`;
}
export function payPill(estado) {
  const s = PAY_STATES[estado] || PAY_STATES.pendiente;
  return `<span class="pill ${s.tone}">${icon(s.icon)}${s.label}</span>`;
}

// ---------- Toasts ----------
let toastBox;
export function toast(msg, tone = "ok", ms = 3600) {
  if (!toastBox) { toastBox = h(`<div class="toasts" role="status" aria-live="polite"></div>`); document.body.appendChild(toastBox); }
  const ic = { ok: "circle-check", bad: "circle-x", warn: "triangle-alert", info: "info" }[tone];
  const el = h(`<div class="toast ${tone}">${icon(ic)}<div>${esc(msg)}</div></div>`);
  toastBox.appendChild(el);
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 260); };
  el.addEventListener("click", close);
  setTimeout(close, ms);
}

// ---------- Modales ----------
const stack = [];
/**
 * Abre un modal. content: string HTML del cuerpo.
 * Devuelve { el, close, body }.
 */
export function modal({ title, body = "", foot = "", size = "", drawer = false, onClose } = {}) {
  const scrim = h(`<div class="scrim ${drawer ? "drawer-scrim" : ""}" role="presentation"></div>`);
  const box = h(`
    <div class="${drawer ? "drawer" : `dialog ${size}`}" role="dialog" aria-modal="true" aria-label="${esc(title || "")}">
      ${title !== null ? `<div class="dialog-head"><h2 class="grow">${title || ""}</h2><button class="btn ghost icon sm" data-close aria-label="Cerrar">${icon("x")}</button></div>` : ""}
      <div class="dialog-body">${body}</div>
      ${foot ? `<div class="dialog-foot">${foot}</div>` : ""}
    </div>`);
  scrim.appendChild(box);
  document.body.appendChild(scrim);
  const prevFocus = document.activeElement;
  document.body.style.overflow = "hidden";

  let closed = false;
  const close = (val) => {
    if (closed) return; closed = true;
    scrim.classList.add("closing");
    setTimeout(() => {
      scrim.remove();
      stack.splice(stack.indexOf(api), 1);
      if (!stack.length) document.body.style.overflow = "";
      prevFocus?.focus?.();
    }, 230);
    onClose?.(val);
  };
  scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
  box.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) close(); });
  const api = { el: box, body: box.querySelector(".dialog-body"), foot: box.querySelector(".dialog-foot"), close, setTitle: (t) => (box.querySelector(".dialog-head h2").innerHTML = t) };
  stack.push(api);
  setTimeout(() => box.querySelector("[autofocus], input:not([type=hidden]):not([type=file]), select, textarea, .btn.primary")?.focus({ preventScroll: true }), 60);
  return api;
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && stack.length) stack[stack.length - 1].close(); });

/** Confirmación antes de acciones destructivas */
export function confirmDialog({ title, text, ok = "Confirmar", danger = false, input = null }) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title, size: "narrow",
      body: `<div class="stack"><p class="muted">${text}</p>${input ? `<div class="field"><label for="cf-in">${esc(input.label)}</label><textarea id="cf-in" class="textarea" placeholder="${esc(input.placeholder || "")}" ${input.required ? "required" : ""}></textarea></div>` : ""}</div>`,
      foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn ${danger ? "danger solid" : "primary"}" data-ok>${ok}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.el.querySelector("[data-ok]").addEventListener("click", () => {
      let val = true;
      if (input) {
        const ta = m.el.querySelector("#cf-in");
        val = ta.value.trim();
        if (input.required && !val) { ta.setAttribute("aria-invalid", "true"); ta.focus(); return; }
      }
      done = true; resolve(val); m.close(val);
    });
  });
}

// ---------- Estados vacíos y carga ----------
export function empty({ icon: ic = "inbox", title, text = "", action = "" }) {
  return `<div class="empty"><div class="glyph">${icon(ic, "i-lg")}</div><h3>${title}</h3>${text ? `<p>${text}</p>` : ""}${action}</div>`;
}
export function errorBox(err, retry = true) {
  console.error(err);
  const msg = friendlyError(err);
  return `<div class="empty"><div class="glyph" style="color:var(--bad)">${icon("triangle-alert", "i-lg")}</div><h3>No pudimos cargar esto</h3><p>${esc(msg)}</p>${retry ? `<button class="btn" onclick="location.reload()">${icon("refresh-cw")}Reintentar</button>` : ""}</div>`;
}
export function skeletonRows(n = 6) {
  return Array.from({ length: n }, () => `<div class="skel-row"><div class="skel" style="width:38px;height:38px;border-radius:50%"></div><div class="grow stack-sm"><div class="skel" style="height:12px;width:42%"></div><div class="skel" style="height:10px;width:26%"></div></div><div class="skel" style="height:24px;width:80px;border-radius:99px"></div></div>`).join("");
}

/** Traduce errores de Firebase a mensajes claros */
export function friendlyError(e) {
  const c = e?.code || e?.message || "";
  const map = {
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/wrong-password": "Correo o contraseña incorrectos.",
    "auth/user-not-found": "No existe una cuenta con ese correo.",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/invalid-email": "El correo no es válido.",
    "auth/network-request-failed": "Sin conexión. Revisa tu internet.",
    "permission-denied": "No tienes permiso para hacer esto.",
    "unavailable": "Sin conexión con el servidor. Se guardará cuando vuelva el internet.",
    "not-found": "El registro ya no existe.",
  };
  for (const k in map) if (c.includes(k)) return map[k];
  return e?.message || "Ocurrió un error inesperado.";
}

/** Pone un botón en estado de carga mientras corre una promesa */
export async function busy(btn, fn) {
  if (!btn) return fn();
  btn.classList.add("loading");
  btn.disabled = true;
  const sp = h(`<span class="spinner"></span>`);
  btn.prepend(sp);
  try { return await fn(); }
  finally { sp.remove(); btn.classList.remove("loading"); btn.disabled = false; }
}

// ---------- Imágenes ----------
/**
 * Comprime una imagen a JPEG (o WebP) para guardarla en Firestore
 * sin pasar de ~250 KB. maxSide en píxeles.
 */
export function compressImage(file, { maxSide = 1280, quality = 0.72, square = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith("image/")) return reject(new Error("El archivo debe ser una imagen."));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width: w, height: hh } = img;
      let sx = 0, sy = 0, sw = w, sh = hh;
      if (square) { const s = Math.min(w, hh); sx = (w - s) / 2; sy = (hh - s) / 2; sw = sh = s; w = hh = s; }
      const k = Math.min(1, maxSide / Math.max(w, hh));
      const c = document.createElement("canvas");
      c.width = Math.round(w * k); c.height = Math.round(hh * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = quality, out = c.toDataURL("image/jpeg", q);
      while (out.length > 340000 && q > 0.35) { q -= 0.08; out = c.toDataURL("image/jpeg", q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen.")); };
    img.src = url;
  });
}

/** Muestra una imagen grande (comprobante) */
export function viewImage(src, title = "Comprobante") {
  modal({ title, size: "wide", body: `<img src="${esc(src)}" alt="${esc(title)}" style="width:100%;border-radius:12px;background:#000">` });
}

/** Contador animado una sola vez (cifras del inicio) */
export function countUp(el, to, fmt = (n) => String(Math.round(n)), ms = 900) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(2, -10 * p);
    el.textContent = fmt(to * (p === 1 ? 1 : e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

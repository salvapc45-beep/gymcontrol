// =====================================================================
// Check-in: escanea el QR del socio con la cámara (o busca por cédula)
// y muestra el veredicto a pantalla completa: verde / amarillo / rojo.
// =====================================================================
import { db } from "../core/backend.js";
import { session, gp } from "../core/session.js";
import { icon, avatar, toast, empty, friendlyError } from "../core/ui.js";
import { today, esc, fmtTime, fmtDate, normCedula, loadScript, initials, usd } from "../core/util.js";
import { checkinVerdict, parseQr, computeState } from "../core/domain.js";
import { openChargeDialog } from "./payments.js";

let scanner = null;

export async function render(view) {
  view.setTitle("Check-in");
  let sound = localStorage.getItem("gc_sound") !== "0";
  let facing = localStorage.getItem("gc_facing") || "environment";
  let plans = {};
  let lastCode = "", lastAt = 0;
  let busy = false;

  view.setActions(`<button class="btn ghost icon" data-sound aria-label="Sonido">${icon(sound ? "volume-2" : "volume-x")}</button>`);
  const soundBtn = document.querySelector(".topbar [data-sound]");
  soundBtn.onclick = () => { sound = !sound; localStorage.setItem("gc_sound", sound ? "1" : "0"); soundBtn.innerHTML = icon(sound ? "volume-2" : "volume-x"); };

  view.el.innerHTML = `
    <div class="checkin">
      <section class="stack">
        <div class="scanner-box" data-box>
          <div id="qr-reader"></div>
          <div class="scanner-idle" data-idle>
            <div><div class="glyph">${icon("scan-line", "i-lg")}</div>
            <h2 style="font-size:20px">Escanear QR del socio</h2>
            <p class="muted small" style="margin:8px auto 18px;max-width:34ch">Apunta la cámara al código que el socio muestra en su celular.</p>
            <button class="btn primary xl" data-start>${icon("camera")}Activar cámara</button></div>
          </div>
          <div class="scan-frame" data-frame hidden><div class="corners"><span></span></div><div class="sweep"></div></div>
        </div>
        <div class="row wrap" data-cam-tools hidden>
          <button class="btn" data-flip>${icon("switch-camera")}Cambiar cámara</button>
          <button class="btn ghost" data-stop>${icon("pause")}Pausar</button>
          <span class="grow"></span><span class="small muted" data-cam-status></span>
        </div>
      </section>
      <section class="stack">
        <div class="panel pad stack">
          <label class="label" for="ci-ced">Entrada manual por cédula</label>
          <form class="manual-form" data-manual><input id="ci-ced" class="input lg tnum" inputmode="numeric" placeholder="Ej. 18456789" autocomplete="off"><button class="btn primary lg" type="submit">${icon("arrow-right")}<span class="sr-only">Verificar</span></button></form>
        </div>
        <div class="panel pad row">
          <div class="grow"><div class="small muted">Aforo ahora</div><div class="aforo"><span class="v" data-aforo>0</span><span class="muted">/ ${session.gym?.aforoMax || "—"}</span></div></div>
          <div style="text-align:right"><div class="small muted">Entradas hoy</div><div style="font-size:22px;font-weight:750" class="tnum" data-today>0</div></div>
        </div>
        <div class="panel"><div class="panel-head"><h2 class="grow">Últimas entradas</h2></div><div class="list" style="margin-top:8px" data-recent></div></div>
      </section>
    </div>`;

  const box = view.el.querySelector("[data-box]");
  (await db.list(gp("plans"))).forEach((p) => (plans[p.id] = p));

  // Entradas de hoy en tiempo real
  const unsub = db.watch(gp("checkins"), { where: [["fecha", "==", today()]] }, (rows) => {
    rows.sort((a, b) => b.ts - a.ts);
    const ok = rows.filter((r) => r.resultado === "permitido");
    const dur = (session.gym?.duracionVisitaMin || 90) * 60000;
    view.el.querySelector("[data-aforo]").textContent = new Set(ok.filter((r) => Date.now() - r.ts < dur).map((r) => r.memberId)).size;
    view.el.querySelector("[data-today]").textContent = ok.length;
    const rec = view.el.querySelector("[data-recent]");
    rec.innerHTML = rows.length ? rows.slice(0, 8).map((c) => {
      const tone = c.tono || (c.resultado === "permitido" ? "ok" : "bad");
      return `<div class="list-row" style="cursor:default"><span class="avatar">${c.fotoURL ? `<img src="${esc(c.fotoURL)}" alt="">` : esc(initials(c.memberNombre))}</span><div class="grow"><div class="primary-text ellipsis">${esc(c.memberNombre)}</div><div class="secondary-text ellipsis">${esc(c.motivo)}</div></div><div class="end"><span class="pill ${tone}">${icon(tone === "ok" ? "circle-check" : tone === "warn" ? "clock-alert" : "circle-x")}${c.resultado === "permitido" ? "Pasó" : "No pasó"}</span><span class="xs muted">${fmtTime(c.ts)}</span></div></div>`;
    }).join("") : empty({ icon: "door-open", title: "Sin entradas todavía", text: "Cada QR escaneado aparece aquí." });
  });

  // ---------- Cámara ----------
  async function start() {
    const status = view.el.querySelector("[data-cam-status]");
    try {
      await loadScript("vendor/html5-qrcode.min.js");
      scanner = scanner || new window.Html5Qrcode("qr-reader", { verbose: false });
      await scanner.start({ facingMode: facing }, { fps: 12, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.62); return { width: s, height: s }; }, aspectRatio: 4 / 3 }, onCode, () => {});
      view.el.querySelector("[data-idle]").hidden = true;
      view.el.querySelector("[data-frame]").hidden = false;
      view.el.querySelector("[data-cam-tools]").hidden = false;
      status.textContent = facing === "user" ? "Cámara frontal" : "Cámara trasera";
    } catch (e) {
      console.warn(e);
      const msg = String(e).includes("NotAllowed") ? "Permiso de cámara negado. Actívalo en la configuración del navegador." : String(e).includes("NotFound") ? "Este dispositivo no tiene cámara. Usa la entrada por cédula." : "No se pudo abrir la cámara. Usa la entrada por cédula.";
      toast(msg, "warn", 6000);
    }
  }
  async function stop() {
    try { if (scanner?.isScanning) await scanner.stop(); } catch {}
    view.el.querySelector("[data-idle]").hidden = false;
    view.el.querySelector("[data-frame]").hidden = true;
    view.el.querySelector("[data-cam-tools]").hidden = true;
  }
  view.el.querySelector("[data-start]").onclick = start;
  view.el.querySelector("[data-stop]").onclick = stop;
  view.el.querySelector("[data-flip]").onclick = async () => { facing = facing === "environment" ? "user" : "environment"; localStorage.setItem("gc_facing", facing); await stop(); start(); };
  if (localStorage.getItem("gc_cam_on") === "1") start();

  function onCode(text) {
    const now = Date.now();
    if (busy || (text === lastCode && now - lastAt < 6000)) return;
    lastCode = text; lastAt = now;
    localStorage.setItem("gc_cam_on", "1");
    const p = parseQr(text);
    if (!p) return showVerdict({ tone: "bad", allowed: false, motivo: "Este código no es un QR de GymControl" }, null);
    if (p.gymId !== session.gymId) return showVerdict({ tone: "bad", allowed: false, motivo: "QR de otro gimnasio" }, null);
    verifyMember(p.memberId, p.token, "qr");
  }

  view.el.querySelector("[data-manual]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inp = view.el.querySelector("#ci-ced");
    const ced = normCedula(inp.value);
    if (!ced) { inp.setAttribute("aria-invalid", "true"); return toast("Escribe una cédula válida.", "warn"); }
    inp.removeAttribute("aria-invalid");
    let found = await db.list(gp("members"), { where: [["cedula", "==", ced]], limit: 1 });
    if (!found.length && ced.startsWith("V-")) found = await db.list(gp("members"), { where: [["cedula", "==", "E-" + ced.slice(2)]], limit: 1 });
    if (!found.length) return toast(`No hay ningún socio con la cédula ${ced}.`, "warn");
    inp.value = "";
    verifyMember(found[0].id, null, "cedula");
  });

  async function verifyMember(memberId, token, metodo) {
    busy = true;
    try {
      const m = await db.get(gp(`members/${memberId}`));
      if (!m) return showVerdict({ tone: "bad", allowed: false, motivo: "Socio no encontrado" }, null);
      if (token !== null && m.qrToken !== token) return showVerdict({ tone: "bad", allowed: false, motivo: "QR desactualizado. Pide al socio abrir su portal." }, m);
      const v = checkinVerdict(m, plans[m.planId], session.gym);
      const ts = Date.now();
      const ops = [{ op: "set", path: gp(`checkins/${db.newId(gp("checkins"))}`), data: { memberId: m.id, memberNombre: m.nombre, fotoURL: m.fotoURL && m.fotoURL.length < 400 ? m.fotoURL : null, fecha: today(), fechaHora: ts, ts, resultado: v.allowed ? "permitido" : "denegado", tono: v.tone, motivo: v.motivo, registradoPor: session.user.uid, metodo } }];
      if (v.allowed) ops.push({ op: "update", path: gp(`members/${m.id}`), data: { ultimaVisita: today() } });
      showVerdict(v, m);
      await db.batch(ops);
    } catch (e) { toast(friendlyError(e), "bad"); }
    finally { setTimeout(() => (busy = false), 600); }
  }

  // ---------- Veredicto a pantalla completa ----------
  function showVerdict(v, m) {
    if (sound) beep(v.tone);
    navigator.vibrate?.(v.tone === "bad" ? [80, 60, 80] : 40);
    const r = box.getBoundingClientRect();
    const ox = ((r.left + r.width / 2) / innerWidth) * 100, oy = ((r.top + r.height / 2) / innerHeight) * 100;
    const word = v.tone === "ok" ? "Adelante" : v.tone === "warn" ? "Pasa" : "No pasa";
    const ic = v.tone === "ok" ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>` : v.tone === "warn" ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><path d="M12 16.5h.01"/><circle cx="12" cy="12" r="9.5"/></svg>` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
    const plan = m ? plans[m.planId] : null;
    const dur = v.tone === "bad" ? 7000 : 4500;
    const el = document.createElement("div");
    el.className = `verdict ${v.tone}`;
    el.style.setProperty("--ox", ox + "%"); el.style.setProperty("--oy", oy + "%"); el.style.setProperty("--dur", dur + "ms");
    el.setAttribute("role", "alertdialog");
    el.setAttribute("aria-label", `${word}. ${m?.nombre || ""}. ${v.motivo}`);
    el.innerHTML = `<div class="verdict-inner">
      ${m ? `<div class="photo">${m.fotoURL ? `<img src="${esc(m.fotoURL)}" alt="">` : esc(initials(m.nombre))}</div>` : ""}
      <div class="word">${ic}${word}</div>
      ${m ? `<div class="who">${esc(m.nombre)}</div>` : ""}
      <div class="why">${esc(v.motivo)}</div>
      ${m ? `<div class="meta"><span>${esc(plan?.nombre || "Sin plan")}</span>${m.fechaVence ? `<span>Vence ${fmtDate(m.fechaVence)}</span>` : ""}${+m.deudaUSD > 0 ? `<span>Debe ${usd(m.deudaUSD)}</span>` : ""}</div>` : ""}
      ${m && v.tone !== "ok" ? `<button class="btn lg" style="--b-bg:rgba(0,0,0,.18);--b-fg:inherit;--b-line:transparent;margin-top:6px" data-charge>${icon("wallet")}Cobrar ahora</button>` : ""}
    </div><div class="timer"></div><div class="hint">Toca para continuar</div>`;
    document.body.appendChild(el);
    let t;
    const close = () => { clearTimeout(t); el.classList.add("leaving"); setTimeout(() => el.remove(), 340); };
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-charge]")) { close(); openChargeDialog({ member: m }); return; }
      close();
    });
    t = setTimeout(close, dur);
  }

  return () => { unsub(); stop(); document.querySelectorAll(".verdict").forEach((x) => x.remove()); };
}

/** Sonido corto distinto para cada resultado */
let ctx;
function beep(tone) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = tone === "ok" ? [880, 1320] : tone === "warn" ? [740, 740] : [220, 180];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tone === "bad" ? "square" : "sine";
      o.frequency.value = f;
      const t0 = ctx.currentTime + i * 0.13;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(tone === "bad" ? 0.08 : 0.18, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      o.connect(g).connect(ctx.destination);
      o.start(t0); o.stop(t0 + 0.13);
    });
  } catch {}
}

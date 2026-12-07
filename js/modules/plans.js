// =====================================================================
// Planes y membresías: tipos, precio en USD, duración, horario permitido.
// Solo el dueño crea o cambia precios (queda en auditoría).
// =====================================================================
import { db } from "../core/backend.js";
import { session, can, gp, auditOp, getRate } from "../core/session.js";
import { icon, modal, toast, busy, empty, skeletonRows, confirmDialog, friendlyError } from "../core/ui.js";
import { usd, bs, esc, parseAmount, round2 } from "../core/util.js";
import { PLAN_TYPES, computeState } from "../core/domain.js";

export async function render(view) {
  view.setTitle("Planes");
  const editable = can.editPlans();
  if (editable) view.setActions(`<button class="btn primary" data-new>${icon("plus")}<span class="hide-m">Nuevo plan</span></button>`);
  document.querySelector(".topbar [data-new]")?.addEventListener("click", () => openPlanForm());

  view.el.innerHTML = `
    <div class="page-head"><div><h1>Planes</h1><p>${editable ? "Precios en dólares. El monto en bolívares se calcula con la tasa BCV del día al cobrar." : "Solo el dueño puede cambiar precios."}</p></div></div>
    <section class="panel"><div class="table-wrap" data-body>${skeletonRows(4)}</div></section>`;

  const rate = await getRate().catch(() => null);
  const members = await db.list(gp("members"));
  const unsub = db.watch(gp("plans"), {}, (plans) => {
    plans.sort((a, b) => (a.orden || 99) - (b.orden || 99));
    const body = view.el.querySelector("[data-body]");
    if (!plans.length) {
      body.innerHTML = empty({ icon: "tag", title: "Aún no hay planes", text: "Crea tu primer plan para empezar a registrar socios y cobros.", action: editable ? `<button class="btn primary" data-new-empty>${icon("plus")}Crear plan</button>` : "" });
      body.querySelector("[data-new-empty]")?.addEventListener("click", () => openPlanForm());
      return;
    }
    body.innerHTML = `<table class="table"><thead><tr><th>Plan</th><th class="hide-m">Tipo</th><th class="r">Precio</th><th class="r hide-m">En Bs hoy</th><th class="hide-m">Horario</th><th class="r">Socios activos</th><th></th></tr></thead><tbody>
      ${plans.map((p) => {
        const n = members.filter((m) => m.planId === p.id && ["activo", "por_vencer"].includes(computeState(m))).length;
        return `<tr data-id="${p.id}" style="${p.activo === false ? "opacity:.5" : ""}">
          <td><div style="font-weight:650">${esc(p.nombre)}</div><div class="xs muted">${p.duracionDias} días${p.activo === false ? " · desactivado" : ""}</div></td>
          <td class="hide-m">${PLAN_TYPES[p.tipo]?.label || p.tipo}</td>
          <td class="r" style="font-weight:700">${usd(p.precioUSD)}</td>
          <td class="r hide-m muted">${rate ? bs(p.precioUSD * rate.tasa) : "—"}</td>
          <td class="hide-m">${p.horarioPermitido ? `${p.horarioPermitido.desde}–${p.horarioPermitido.hasta}` : '<span class="muted">Libre</span>'}</td>
          <td class="r tnum">${n}</td>
          <td class="r">${editable ? icon("chevron-right", "i-sm muted") : ""}</td></tr>`;
      }).join("")}</tbody></table>`;
  });
  view.el.querySelector("[data-body]").addEventListener("click", async (e) => {
    const tr = e.target.closest("[data-id]");
    if (tr && editable) openPlanForm(await db.get(gp(`plans/${tr.dataset.id}`)));
  });
  return unsub;
}

function openPlanForm(plan = null) {
  const p = plan || { tipo: "mensual", duracionDias: 30, activo: true };
  const m = modal({
    title: plan ? "Editar plan" : "Nuevo plan",
    body: `<form class="stack" novalidate>
      <div class="field"><label for="pl-n">Nombre del plan</label><input id="pl-n" class="input" placeholder="Ej. Mensual libre" value="${esc(p.nombre || "")}"></div>
      <div class="grid-2">
        <div class="field"><label for="pl-t">Tipo</label><select id="pl-t" class="select">${Object.entries(PLAN_TYPES).map(([k, t]) => `<option value="${k}" ${k === p.tipo ? "selected" : ""}>${t.label}</option>`).join("")}</select></div>
        <div class="field"><label for="pl-d">Duración (días)</label><input id="pl-d" class="input tnum" inputmode="numeric" value="${p.duracionDias || 30}"></div>
        <div class="field"><label for="pl-p">Precio en dólares</label><div class="input-group">${icon("dollar-sign")}<input id="pl-p" class="input tnum" inputmode="decimal" value="${p.precioUSD ?? ""}"></div></div>
        <div class="field" data-clases ${p.tipo === "paquete_clases" ? "" : "hidden"}><label for="pl-c">Clases incluidas</label><input id="pl-c" class="input tnum" inputmode="numeric" value="${p.clasesIncluidas || ""}"></div>
      </div>
      <label class="check"><input type="checkbox" data-hor ${p.horarioPermitido ? "checked" : ""}> Restringir horario de entrada</label>
      <div class="grid-2" data-hor-box ${p.horarioPermitido ? "" : "hidden"}>
        <div class="field"><label for="pl-h1">Desde</label><input id="pl-h1" class="input" type="time" value="${p.horarioPermitido?.desde || "05:00"}"></div>
        <div class="field"><label for="pl-h2">Hasta</label><input id="pl-h2" class="input" type="time" value="${p.horarioPermitido?.hasta || "12:00"}"></div>
      </div>
      <label class="check"><input type="checkbox" data-act ${p.activo !== false ? "checked" : ""}> Plan activo (disponible para nuevos cobros)</label>
    </form>`,
    foot: `<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" data-save>${icon("check")}Guardar plan</button>`,
  });
  const f = m.el.querySelector("form");
  f.querySelector("#pl-t").onchange = (e) => {
    f.querySelector("[data-clases]").hidden = e.target.value !== "paquete_clases";
    if (!plan) f.querySelector("#pl-d").value = PLAN_TYPES[e.target.value].dias;
  };
  f.querySelector("[data-hor]").onchange = (e) => (f.querySelector("[data-hor-box]").hidden = !e.target.checked);

  m.el.querySelector("[data-save]").onclick = (e) => busy(e.currentTarget, async () => {
    const nombre = f.querySelector("#pl-n").value.trim();
    const precio = parseAmount(f.querySelector("#pl-p").value);
    const dias = parseInt(f.querySelector("#pl-d").value, 10);
    if (!nombre) return toast("Ponle un nombre al plan.", "warn");
    if (!(precio >= 0 && precio < 10000)) return toast("Escribe un precio válido en dólares.", "warn");
    if (!(dias >= 1 && dias <= 730)) return toast("La duración debe estar entre 1 y 730 días.", "warn");
    const data = {
      nombre, tipo: f.querySelector("#pl-t").value, precioUSD: round2(precio), duracionDias: dias,
      clasesIncluidas: f.querySelector("#pl-t").value === "paquete_clases" ? parseInt(f.querySelector("#pl-c").value, 10) || null : null,
      horarioPermitido: f.querySelector("[data-hor]").checked ? { desde: f.querySelector("#pl-h1").value, hasta: f.querySelector("#pl-h2").value } : null,
      activo: f.querySelector("[data-act]").checked,
    };
    try {
      if (plan) {
        const ops = [{ op: "update", path: gp(`plans/${plan.id}`), data }];
        if (plan.precioUSD !== data.precioUSD) ops.push(auditOp("cambio_precio", { entidad: "plans", entidadId: plan.id, antes: { precioUSD: plan.precioUSD }, despues: { precioUSD: data.precioUSD }, nota: nombre }));
        else ops.push(auditOp("editar_plan", { entidad: "plans", entidadId: plan.id, antes: { nombre: plan.nombre, duracionDias: plan.duracionDias }, despues: { nombre, duracionDias: dias } }));
        await db.batch(ops);
      } else {
        const id = db.newId(gp("plans"));
        await db.batch([{ op: "set", path: gp(`plans/${id}`), data: { ...data, orden: Date.now() } }, auditOp("crear_plan", { entidad: "plans", entidadId: id, despues: { nombre, precioUSD: data.precioUSD } })]);
      }
      m.close(); toast("Plan guardado.");
    } catch (ex) { toast(friendlyError(ex), "bad"); }
  });
}

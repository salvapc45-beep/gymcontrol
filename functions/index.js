// =====================================================================
// GymControl — Cloud Functions (estructura preparada para la Fase 2)
// ---------------------------------------------------------------------
// Requieren el plan Blaze de Firebase. Despliega con:
//   cd functions && npm install && cd .. && firebase deploy --only functions
// Nada de esto es necesario para que la Fase 1 funcione.
// =====================================================================
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();
const TZ = "America/Caracas";

/** Fecha de hoy en Caracas "YYYY-MM-DD" */
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/**
 * ALERTAS DIARIAS — todos los días a las 7:00 a. m. (Caracas).
 * Fase 2: revisa los socios de cada gimnasio y crea documentos en
 * gyms/{gymId}/notifications con { tipo, destinatario, canal, mensaje, estado }.
 * Tipos al socio: bienvenida, faltan3, venceHoy, vencido3, inactivo10,
 * vencido30, cumpleanos, finCongelamiento, paqueteCasiAgotado.
 * Tipos al personal: comprobanteNuevo, checkinVencido, resumenDiario,
 * resumenSemanal, diferenciaCaja, pagoAnulado, precioCambiado, stockBajo,
 * aforoAlto, tasaNoActualizada.
 */
exports.alertasDiarias = onSchedule({ schedule: "0 7 * * *", timeZone: TZ }, async () => {
  const hoy = today();
  const gyms = await db.collection("gyms").where("estadoSuscripcion", "!=", "suspendido").get();
  for (const g of gyms.docs) {
    // TODO Fase 2: recorrer members, calcular estado y crear notificaciones
    // usando g.data().configAlertas.textos y las variables {nombre} {gym} {fecha} {monto} {link}.
    await g.ref.update({ ultimaRevisionAlertas: hoy });
  }
});

/**
 * TASA BCV — Fase 2: obtener la tasa oficial del día y guardarla en
 * exchangeRates/{YYYY-MM-DD} = { fecha, tasa, fuente: "BCV" }.
 * Mientras tanto, cada gimnasio registra la tasa a mano en Cobros.
 */
exports.tasaBCV = onSchedule({ schedule: "30 6,13 * * 1-5", timeZone: TZ }, async () => {
  // TODO Fase 2: consultar la fuente oficial y guardar.
});

/**
 * WHATSAPP BUSINESS — Fase 2: función invocable que envía una plantilla
 * aprobada con la API oficial (Cloud API de Meta). El frontend la llamará
 * desde sendWhatsApp() en js/core/whatsapp.js sin cambiar nada más.
 * Nunca usar librerías no oficiales de WhatsApp.
 */
// exports.enviarWhatsApp = onCall(async (req) => { ... });

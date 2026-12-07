// =====================================================================
// Envío por WhatsApp — función AISLADA.
// Versión 1: abre wa.me con el mensaje listo (el personal lo envía).
// Fase siguiente: reemplazar el cuerpo de sendWhatsApp() por una llamada
// a una Cloud Function que use la API oficial de WhatsApp Business
// (plantillas aprobadas). El resto del sistema no cambia.
// Nunca usar librerías no oficiales de WhatsApp.
// =====================================================================
import { waNumber } from "./util.js";

/**
 * @param {{ telefono: string, mensaje: string, plantilla?: string, variables?: object }} p
 * @returns {Promise<{ ok: boolean, canal: "wa.me" | "api" }>}
 */
export async function sendWhatsApp({ telefono, mensaje }) {
  const url = `https://wa.me/${waNumber(telefono)}?text=${encodeURIComponent(mensaje)}`;
  window.open(url, "_blank", "noopener");
  return { ok: true, canal: "wa.me" };
}

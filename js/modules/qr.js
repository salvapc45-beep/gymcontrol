// =====================================================================
// Generador de códigos QR (qrcode-generator, cargado bajo demanda)
// =====================================================================
import { loadScript } from "../core/util.js";

/**
 * Devuelve el SVG de un QR.
 * @param {string} text contenido
 * @param {number} cell tamaño de cada módulo (solo afecta la descarga)
 */
export async function qrSvg(text, cell = 4) {
  await loadScript("vendor/qrcode-generator.js");
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: cell, margin: cell * 2, scalable: true, alt: "Código QR" });
}

// =====================================================================
// Elige el backend: Firebase real o modo demo (localStorage).
// Todo el sistema importa `db` desde aquí.
// =====================================================================
import { DEMO } from "../config.js";

const mod = DEMO ? await import("./db-demo.js") : await import("./db-firebase.js");
export const db = mod.db;

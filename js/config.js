// =====================================================================
// Configuración de Firebase
// ---------------------------------------------------------------------
// Configuración pública de la app web (no es secreta: la seguridad la dan
// las reglas de firestore.rules). Proyecto: gymcontrol-cc273.
// Para usar otro proyecto, pega aquí la configuración de tu app web (Consola de Firebase →
// Configuración del proyecto → Tus apps → SDK). Mientras apiKey esté
// vacío, GymControl arranca en MODO DEMO: datos ficticios guardados solo
// en este navegador, ideal para mostrarle el sistema a un gimnasio.
// =====================================================================
export const firebaseConfig = {
  apiKey: "AIzaSyDAQb4lzjS8k4VcT7e6I2CpEnIgh2TOLTY",
  authDomain: "gymcontrol-cc273.firebaseapp.com",
  projectId: "gymcontrol-cc273",
  storageBucket: "gymcontrol-cc273.firebasestorage.app",
  messagingSenderId: "56299045022",
  appId: "1:56299045022:web:811c6712b96062808e3b8f"
};

// Versión del SDK de Firebase cargado desde el CDN oficial de Google
export const FIREBASE_SDK = "10.12.2";

// true = guardar comprobantes y fotos en Firebase Storage (requiere plan Blaze).
// false = comprimir y guardar dentro de Firestore (plan Spark gratis).
export const USE_STORAGE = false;

// Modo demo con ?demo=1 en la URL aunque haya configuración (para presentaciones)
const forceDemo = new URLSearchParams(location.search).has("demo");
export const DEMO = forceDemo || !firebaseConfig.apiKey;

export const APP_NAME = "GymControl";
export const APP_VERSION = "1.0.0-fase1";

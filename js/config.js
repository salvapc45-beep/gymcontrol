// =====================================================================
// Configuración de Firebase
// ---------------------------------------------------------------------
// Pega aquí la configuración de tu app web (Consola de Firebase →
// Configuración del proyecto → Tus apps → SDK). Mientras apiKey esté
// vacío, GymControl arranca en MODO DEMO: datos ficticios guardados solo
// en este navegador, ideal para mostrarle el sistema a un gimnasio.
// =====================================================================
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Versión del SDK de Firebase cargado desde el CDN oficial de Google
export const FIREBASE_SDK = "10.12.2";

// true = guardar comprobantes y fotos en Firebase Storage (requiere plan Blaze).
// false = comprimir y guardar dentro de Firestore (plan Spark gratis).
export const USE_STORAGE = false;

// Forzar modo demo con ?demo=1 en la URL aunque haya configuración
const forceDemo = new URLSearchParams(location.search).has("demo");
export const DEMO = forceDemo || !firebaseConfig.apiKey;

export const APP_NAME = "GymControl";
export const APP_VERSION = "1.0.0-fase1";

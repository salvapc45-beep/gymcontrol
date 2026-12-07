// =====================================================================
// Adaptador Firebase (Auth + Firestore + Storage opcional)
// Misma API que db-demo.js para que el resto del código no cambie.
// =====================================================================
import { firebaseConfig, FIREBASE_SDK, USE_STORAGE } from "../config.js";

const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK}`;
const [appMod, authMod, fsMod] = await Promise.all([
  import(`${base}/firebase-app.js`),
  import(`${base}/firebase-auth.js`),
  import(`${base}/firebase-firestore.js`),
]);

const app = appMod.initializeApp(firebaseConfig);
const auth = authMod.getAuth(app);
const fs = fsMod.initializeFirestore(app, {
  localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
});

// App secundaria: permite al dueño/superadmin crear cuentas de otras
// personas sin cerrar su propia sesión.
let secondaryAuth = null;
function getSecondaryAuth() {
  if (!secondaryAuth) {
    const app2 = appMod.initializeApp(firebaseConfig, "secundaria");
    secondaryAuth = authMod.getAuth(app2);
  }
  return secondaryAuth;
}

const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, query, where, orderBy, limit, onSnapshot, writeBatch } = fsMod;

const ref = (path) => doc(fs, path);
const col = (path) => collection(fs, path);
const snapToObj = (s) => (s.exists() ? { id: s.id, ...s.data() } : null);

function buildQuery(path, opts = {}) {
  const parts = [];
  (opts.where || []).forEach(([f, op, v]) => parts.push(where(f, op, v)));
  if (opts.orderBy) parts.push(orderBy(opts.orderBy[0], opts.orderBy[1] || "asc"));
  if (opts.limit) parts.push(limit(opts.limit));
  return query(col(path), ...parts);
}

// Firestore no acepta undefined: lo limpiamos
function clean(o) {
  if (Array.isArray(o)) return o.map(clean);
  if (o && typeof o === "object") {
    const r = {};
    for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = clean(v);
    return r;
  }
  return o;
}

export const db = {
  mode: "firebase",

  auth: {
    current: () => auth.currentUser,
    onChange: (cb) => authMod.onAuthStateChanged(auth, cb),
    signIn: (email, pw) => authMod.signInWithEmailAndPassword(auth, email, pw).then((c) => c.user),
    signOut: () => authMod.signOut(auth),
    signUp: (email, pw) => authMod.createUserWithEmailAndPassword(auth, email, pw).then((c) => c.user),
    resetPassword: (email) => authMod.sendPasswordResetEmail(auth, email),
    /** Crea una cuenta para otra persona (recepción, entrenador, socio) */
    async createUserAsAdmin(email, pw) {
      const a2 = getSecondaryAuth();
      const cred = await authMod.createUserWithEmailAndPassword(a2, email, pw);
      const uid = cred.user.uid;
      await authMod.signOut(a2);
      return uid;
    },
  },

  async get(path) { return snapToObj(await getDoc(ref(path))); },
  async list(path, opts) { return (await getDocs(buildQuery(path, opts))).docs.map(snapToObj); },
  async add(path, data) { return (await addDoc(col(path), clean(data))).id; },
  set: (path, data, merge = false) => setDoc(ref(path), clean(data), { merge }),
  update: (path, data) => updateDoc(ref(path), clean(data)),
  remove: (path) => deleteDoc(ref(path)),
  newId: (path) => doc(col(path)).id,

  async batch(ops) {
    // Firestore permite 500 operaciones por lote
    for (let i = 0; i < ops.length; i += 450) {
      const b = writeBatch(fs);
      for (const o of ops.slice(i, i + 450)) {
        if (o.op === "set") b.set(ref(o.path), clean(o.data), { merge: !!o.merge });
        else if (o.op === "update") b.update(ref(o.path), clean(o.data));
        else if (o.op === "delete") b.delete(ref(o.path));
      }
      await b.commit();
    }
  },

  watch(path, opts, cb) {
    return onSnapshot(buildQuery(path, opts), (qs) => cb(qs.docs.map(snapToObj)), (e) => console.warn("watch", path, e));
  },
  watchDoc(path, cb) {
    return onSnapshot(ref(path), (s) => cb(snapToObj(s)), (e) => console.warn("watchDoc", path, e));
  },

  /** Guarda una imagen. Con plan Spark devuelve el dataURL comprimido (va dentro del documento). */
  async uploadImage(path, dataUrl) {
    if (!USE_STORAGE) return dataUrl;
    const st = await import(`${base}/firebase-storage.js`);
    const storage = st.getStorage(app);
    const r = st.ref(storage, path);
    await st.uploadString(r, dataUrl, "data_url");
    return st.getDownloadURL(r);
  },
};

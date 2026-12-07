// =====================================================================
// Adaptador DEMO: imita Firestore + Auth guardando todo en localStorage.
// Sirve para presentar GymControl a un gimnasio sin configurar Firebase.
// =====================================================================

const KEY = "gymcontrol_demo_v1";
let state = load();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { return fresh(); }
}
function fresh() { return { docs: {}, users: {}, session: null }; }
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { console.warn("Demo: almacenamiento lleno", e); }
  }, 60);
}

const parentOf = (path) => path.split("/").slice(0, -1).join("/");
const idOf = (path) => path.split("/").pop();
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const tick = () => new Promise((r) => setTimeout(r, 0));

function newId() {
  const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let s = ""; const a = crypto.getRandomValues(new Uint8Array(20));
  for (const b of a) s += c[b % c.length];
  return s;
}

function matches(d, [f, op, v]) {
  const x = f.split(".").reduce((o, k) => (o == null ? undefined : o[k]), d);
  switch (op) {
    case "==": return x === v;
    case "!=": return x !== v;
    case "<": return x < v;
    case "<=": return x <= v;
    case ">": return x > v;
    case ">=": return x >= v;
    case "in": return v.includes(x);
    case "not-in": return !v.includes(x);
    case "array-contains": return Array.isArray(x) && x.includes(v);
    default: return true;
  }
}

function runQuery(colPath, opts = {}) {
  const prefix = colPath + "/";
  let rows = [];
  for (const [p, data] of Object.entries(state.docs)) {
    if (p.startsWith(prefix) && !p.slice(prefix.length).includes("/")) rows.push({ id: idOf(p), ...clone(data) });
  }
  for (const w of opts.where || []) rows = rows.filter((d) => matches(d, w));
  if (opts.orderBy) {
    const [f, dir] = opts.orderBy;
    rows.sort((a, b) => (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * (dir === "desc" ? -1 : 1));
  }
  if (opts.limit) rows = rows.slice(0, opts.limit);
  return rows;
}

// --- Observadores (tiempo real simulado) ---
const watchers = new Set();
const authWatchers = new Set();
function notify(paths) {
  const cols = new Set(paths.map(parentOf));
  for (const w of watchers) {
    if (w.doc ? paths.includes(w.path) : cols.has(w.path)) queueMicrotask(() => w.fire());
  }
}
// Cambios desde otra pestaña (p. ej. el portal del socio abierto aparte)
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  state = load();
  for (const w of watchers) w.fire();
});

function writeDoc(path, data, merge) {
  state.docs[path] = merge ? { ...(state.docs[path] || {}), ...clone(data) } : clone(data);
}
function userFromUid(uid) {
  const u = Object.values(state.users).find((x) => x.uid === uid);
  return u ? { uid: u.uid, email: u.email } : null;
}
function authError(code) { const e = new Error(code); e.code = code; return e; }

export const db = {
  mode: "demo",

  auth: {
    current: () => (state.session ? userFromUid(state.session) : null),
    onChange(cb) {
      authWatchers.add(cb);
      queueMicrotask(() => cb(db.auth.current()));
      return () => authWatchers.delete(cb);
    },
    async signIn(email, pw) {
      await new Promise((r) => setTimeout(r, 350));
      const u = state.users[String(email).toLowerCase().trim()];
      if (!u) throw authError("auth/invalid-credential");
      if (u.pw !== pw) throw authError("auth/invalid-credential");
      state.session = u.uid; save();
      authWatchers.forEach((cb) => cb(userFromUid(u.uid)));
      return userFromUid(u.uid);
    },
    async signOut() {
      state.session = null; save();
      authWatchers.forEach((cb) => cb(null));
    },
    async signUp(email, pw) {
      const uid = await db.auth.createUserAsAdmin(email, pw);
      state.session = uid; save();
      authWatchers.forEach((cb) => cb(userFromUid(uid)));
      return userFromUid(uid);
    },
    async createUserAsAdmin(email, pw) {
      const key = String(email).toLowerCase().trim();
      if (state.users[key]) throw authError("auth/email-already-in-use");
      if (String(pw).length < 6) throw authError("auth/weak-password");
      const uid = "u_" + newId().slice(0, 16);
      state.users[key] = { uid, email: key, pw };
      save();
      return uid;
    },
    async resetPassword() { /* en demo no se envían correos */ },
  },

  async get(path) { await tick(); const d = state.docs[path]; return d ? { id: idOf(path), ...clone(d) } : null; },
  async list(path, opts) { await tick(); return runQuery(path, opts); },
  async add(path, data) { const id = newId(); writeDoc(`${path}/${id}`, data); save(); notify([`${path}/${id}`]); return id; },
  async set(path, data, merge = false) { writeDoc(path, data, merge); save(); notify([path]); },
  async update(path, data) {
    if (!state.docs[path]) throw authError("not-found");
    writeDoc(path, data, true); save(); notify([path]);
  },
  async remove(path) { delete state.docs[path]; save(); notify([path]); },
  newId: () => newId(),
  async batch(ops) {
    const touched = [];
    for (const o of ops) {
      if (o.op === "set") writeDoc(o.path, o.data, !!o.merge);
      else if (o.op === "update") writeDoc(o.path, o.data, true);
      else if (o.op === "delete") delete state.docs[o.path];
      touched.push(o.path);
    }
    save(); notify(touched);
  },
  watch(path, opts, cb) {
    const w = { path, fire: () => cb(runQuery(path, opts)) };
    watchers.add(w); queueMicrotask(w.fire);
    return () => watchers.delete(w);
  },
  watchDoc(path, cb) {
    const w = { path, doc: true, fire: () => cb(state.docs[path] ? { id: idOf(path), ...clone(state.docs[path]) } : null) };
    watchers.add(w); queueMicrotask(w.fire);
    return () => watchers.delete(w);
  },
  async uploadImage(_path, dataUrl) { return dataUrl; },

  // --- Solo demo ---
  isEmpty: () => Object.keys(state.docs).length === 0,
  reset() { state = fresh(); localStorage.removeItem(KEY); },
  flush() { clearTimeout(saveTimer); localStorage.setItem(KEY, JSON.stringify(state)); },
};

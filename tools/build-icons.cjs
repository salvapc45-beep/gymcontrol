// Genera js/core/icons.js con solo los iconos de Lucide que usa la app.
// Uso: npm i lucide@0.460.0 en una carpeta temporal y luego:
//   node tools/build-icons.cjs <ruta a node_modules/lucide>
const fs = require("fs"), path = require("path");
const lucidePath = process.argv[2];
global.window = global;
const L = require(path.join(lucidePath, "dist/umd/lucide.js")).icons;
const root = path.join(__dirname, "..", "js");
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith(".js") && f !== "icons.js") files.push(p); } })(root);
const names = new Set();
const pascal = (k) => k.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)["'`]/g)) if (L[pascal(m[1])]) names.add(m[1]);
}
const toSvg = (nodes) => nodes.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
const out = {};
[...names].sort().forEach((n) => (out[n] = toSvg(L[pascal(n)][2])));
fs.writeFileSync(path.join(root, "core", "icons.js"), "// Generado por tools/build-icons.cjs — subconjunto de Lucide (ISC License)\nexport const ICONS = " + JSON.stringify(out, null, 0).replace(/","/g, '",\n"') + ";\n");
console.log(names.size, "iconos");

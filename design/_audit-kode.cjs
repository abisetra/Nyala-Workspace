// Audit ringan: file tak terpakai & import tak terpakai (heuristik).
const fs = require("node:fs");
const path = require("node:path");

const root = "client/src";
const berkas = [];

function jelajah(dir) {
  for (const nama of fs.readdirSync(dir)) {
    const p = path.join(dir, nama);
    const st = fs.statSync(p);
    if (st.isDirectory()) jelajah(p);
    else if (/\.(js|jsx)$/.test(nama)) berkas.push(p);
  }
}
jelajah(root);

const isi = new Map(berkas.map((f) => [f, fs.readFileSync(f, "utf8")]));

// 1) file yang tidak pernah diimpor
const entry = new Set(["client/src/main.jsx", "client/src/App.jsx"]);
const takDipakai = [];
for (const f of berkas) {
  if (entry.has(f.replace(/\\/g, "/"))) continue;
  const base = path.basename(f).replace(/\.(js|jsx)$/, "");
  const dipakai = [...isi.entries()].some(([lain, teks]) => {
    if (lain === f) return false;
    return new RegExp(`from ["'][^"']*${base}(\\.jsx?)?["']|import\\(["'][^"']*${base}`).test(teks);
  });
  if (!dipakai) takDipakai.push(f);
}

console.log("== File tidak diimpor siapa pun ==");
console.log(takDipakai.length ? takDipakai.join("\n") : "(tidak ada)");

// 2) import bernama yang tidak dipakai
console.log("\n== Import bernama tak terpakai (per file) ==");
let totalTemuan = 0;
for (const [f, teks] of isi.entries()) {
  const temuan = [];
  const re = /import\s*\{([^}]+)\}\s*from\s*["'][^"']+["'];/g;
  let m;
  while ((m = re.exec(teks))) {
    const nama = m[1]
      .split(",")
      .map((x) => x.trim().split(/\s+as\s+/).pop())
      .filter((x) => x && /^[A-Za-z_$][\w$]*$/.test(x));
    for (const n of nama) {
      const jumlah = (teks.match(new RegExp(`\\b${n}\\b`, "g")) || []).length;
      if (jumlah <= 1) temuan.push(n);
    }
  }
  if (temuan.length) {
    totalTemuan += temuan.length;
    console.log(f.replace(/\\/g, "/") + ": " + temuan.join(", "));
  }
}
console.log("total:", totalTemuan);

// 3) 10 file terbesar
console.log("\n== 10 file terbesar ==");
[...berkas]
  .map((f) => ({ f, kb: Math.round(fs.statSync(f).size / 1024) }))
  .sort((a, b) => b.kb - a.kb)
  .slice(0, 10)
  .forEach((x) => console.log(String(x.kb).padStart(4) + " KB  " + x.f.replace(/\\/g, "/")));

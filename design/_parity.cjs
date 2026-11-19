// Uji paritas tampilan MODERN vs KLASIK: memastikan angka & fitur inti sama.
// Pemakaian: node design/_parity.cjs <sid>
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9800 + Math.floor(Math.random() * 150);
const SID = process.argv[2];
const BASE = "http://localhost:5373";
const SETCOOKIE = "http://localhost:8099/design/_setcookie.html";

const profile = path.join(process.env.TEMP || "/tmp", "cdp-parity-" + Date.now());
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--remote-debugging-port=" + PORT,
    "--user-data-dir=" + profile,
    "--window-size=1400,1000",
    "about:blank",
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch("http://127.0.0.1:" + PORT + "/json/list");
      const list = await res.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      /* belum siap */
    }
    await sleep(400);
  }
  throw new Error("target CDP tidak ditemukan");
}

(async () => {
  const t = await target();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
      setTimeout(() => {
        if (pending.has(mid)) {
          pending.delete(mid);
          reject(new Error("timeout " + method));
        }
      }, 30000);
    });

  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("ws error"));
  });
  ws.onmessage = (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message));
      else resolve(m.result);
    }
  };

  await send("Page.enable");
  await send("Runtime.enable");

  async function buka(url) {
    await send("Page.navigate", { url });
    await sleep(9000);
    const r = await send("Runtime.evaluate", {
      expression: "document.body.innerText",
      returnByValue: true,
    });
    return String(r.result?.value || "");
  }

  const hasil = {};
  async function ambil(label, targetUrl) {
    hasil[label] = await buka(SETCOOKIE + "?sid=" + SID + "&to=" + encodeURIComponent(targetUrl));
  }

  await ambil("modern_dashboard", BASE + "/?design=fresh#dashboard");
  await ambil("klasik_dashboard", BASE + "/?design=classic#dashboard");
  await ambil("modern_okr", BASE + "/?design=fresh#okr");
  await ambil("klasik_okr", BASE + "/?design=classic#okr-monitoring");
  await ambil("modern_bulanan", BASE + "/?design=fresh#settings:bulanan");
  await ambil("klasik_bulanan", BASE + "/?design=classic#settings:okr_monthly");
  await ambil("modern_keamanan", BASE + "/?design=fresh#settings:keamanan");
  await ambil("klasik_keamanan", BASE + "/?design=classic#settings:security");

  fs.mkdirSync("design/_parity-out", { recursive: true });
  for (const [k, v] of Object.entries(hasil)) {
    fs.writeFileSync("design/_parity-out/" + k + ".txt", v, "utf8");
  }

  const cek = [];
  const tambah = (nama, lolos, catatan) => cek.push({ nama, lolos, catatan: catatan || "" });
  const ada = (teks, ...kata) => {
    const t = teks.toLowerCase();
    return kata.every((k) => t.includes(String(k).toLowerCase()));
  };
  const nilaiRevenue = (teks) => {
    const m = teks.match(/Rp[ ]?[0-9][0-9.,]*[ ]?(jt|juta|m|rb)?/i);
    return m ? m[0].replace(/\s+/g, " ").trim() : "";
  };
  const persen = (teks, angka) => {
    const rapat = teks.split(" ").join("").split(String.fromCharCode(10)).join("");
    return rapat.includes(angka + "%") || rapat.includes(angka + ".0%");
  };

  const md = hasil.modern_dashboard;
  tambah("modern dashboard: 2 objective", ada(md, "Objective") && ada(md, "\n2\n"), "");
  tambah("modern dashboard: 4 key result", ada(md, "Key Result") && ada(md, "\n4\n"), "");
  tambah("modern dashboard: rata-rata 67%", ada(md, "Rata-rata progres") && persen(md, "67"), "");
  tambah("modern dashboard: kartu revenue ada", ada(md, "Revenue"), "");

  const kd = hasil.klasik_dashboard;
  tambah("klasik dashboard: 2 objective", ada(kd, "Objective") && ada(kd, "\n2\n"), "");
  tambah("klasik dashboard: 4 key result", ada(kd, "Key Result") && ada(kd, "\n4\n"), "");
  tambah("klasik dashboard: rata-rata 67%", ada(kd, "Rata-rata progres") && persen(kd, "67"), "");
  tambah("klasik dashboard: kartu revenue ada", ada(kd, "Revenue"), "");

  const mo = hasil.modern_okr;
  tambah("modern okr: 2 objective / 4 KR", ada(mo, "2 objective") && ada(mo, "4 key result"), "");
  tambah("modern okr: persen 75", persen(mo, "75"), "");
  tambah("modern okr: persen 70", persen(mo, "70"), "");
  tambah("modern okr: persen 52", persen(mo, "52"), "");
  tambah("modern okr: persen 67", persen(mo, "67"), "");
  tambah("modern okr: status on track + problem", ada(mo, "On track") && ada(mo, "Problem"), "");

  const ko = hasil.klasik_okr;
  tambah("klasik okr: persen 75", persen(ko, "75"), "");
  tambah("klasik okr: persen 70", persen(ko, "70"), "");
  tambah("klasik okr: persen 52", persen(ko, "52"), "");
  tambah("klasik okr: persen 67", persen(ko, "67"), "");
  tambah("klasik okr: status on track", ada(ko, "On Track") || ada(ko, "on track"), "");
  tambah("klasik okr: switch semua/saya", ada(ko, "Semua OKR") && ada(ko, "OKR Saya"), "");

  const mb = hasil.modern_bulanan;
  const kb = hasil.klasik_bulanan;
  tambah("modern master bulanan", ada(mb, "Manajemen OKR Bulanan"), "");
  tambah("klasik master bulanan", ada(kb, "Manajemen OKR Bulanan"), "");
  tambah("modern kelola periode", ada(mb, "Kelola Periode"), "");
  tambah("klasik kelola periode", ada(kb, "Kelola Periode"), "");
  tambah("master: KR tampil di dua desain", ada(mb, "Closing 20 deals baru") && ada(kb, "Closing 20 deals baru"), "");
  tambah("master: persen 75 sama", persen(mb, "75") && persen(kb, "75"), "");

  const mk = hasil.modern_keamanan;
  const kk = hasil.klasik_keamanan;
  tambah("modern: tab Keamanan", ada(mk, "Keamanan") && ada(mk, "Password lama"), "");
  tambah("klasik: tab Keamanan", ada(kk, "Keamanan") && ada(kk, "Password Lama"), "");
  tambah("keamanan: sesi saat ini", ada(mk, "Sesi saat ini") && ada(kk, "Sesi Aktif"), "");

  tambah(
    "revenue dashboard sama di dua desain",
    nilaiRevenue(md) === nilaiRevenue(kd),
    nilaiRevenue(md) + " vs " + nilaiRevenue(kd)
  );

  const menu = ["Dashboard", "OKR Monitoring", "Workspaces", "Direct Messages", "Pengaturan"];
  tambah("menu utama modern", menu.every((m) => md.includes(m)), "");
  tambah("menu utama klasik", menu.every((m) => kd.includes(m)), "");

  console.log("=== HASIL UJI PARITAS ===");
  for (const c of cek) {
    console.log((c.lolos ? "OK   " : "GAGAL") + "  " + c.nama);
  }
  const gagal = cek.filter((c) => !c.lolos);
  console.log("\nRINGKASAN: " + (cek.length - gagal.length) + "/" + cek.length + " lolos");

  ws.close();
  chrome.kill();
  process.exit(gagal.length ? 1 : 0);
})().catch((e) => {
  console.error("ERR:", e.message);
  chrome.kill();
  process.exit(2);
});

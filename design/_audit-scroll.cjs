// Audit scroll SEMUA halaman: cari konten yang terpotong tanpa wadah scroll.
// Pakai: SID=<sesi> node design/_audit-scroll.cjs "fresh,classic"
const { spawn } = require("node:child_process");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9400 + Math.floor(Math.random() * 300);
const SID = process.env.SID || "";
const DESIGNS = (process.argv[2] || "fresh,classic").split(",");
const BASE = "http://localhost:5373/";

const HALAMAN = {
  fresh: ["dashboard", "okr", "workspaces", "dm", "settings", "role-management", "theme-design", "pages",
    "halaman:ruang-informasi-panduan-penyala"],
  classic: ["dashboard", "okr-monitoring", "pm-workspaces", "direct-messages", "settings", "role-management",
    "theme-design", "pages", "page:ruang-informasi-panduan-penyala"],
};

const profile = path.join(process.env.TEMP || "/tmp", "cdp-audit-" + Date.now());
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--window-size=1440,760", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let t = null;
  for (let i = 0; i < 40 && !t; i += 1) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      t = l.find((x) => x.type === "page" && x.webSocketDebuggerUrl);
    } catch (e) { /* belum siap */ }
    if (!t) await sleep(400);
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const pend = new Map();
  const send = (m, p = {}) => new Promise((res, rej) => {
    const i = ++id;
    pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error("timeout " + m)); } }, 25000);
  });
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pend.has(m.id)) {
      const { res, rej } = pend.get(m.id);
      pend.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    }
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  if (SID) {
    await send("Network.setCookie", { name: "nyalaos_session", value: SID, domain: "localhost", path: "/" });
  }

  const audit = `(() => {
    const main = document.querySelector("main") || document.body;
    const tampil = (el) => {
      const cs = getComputedStyle(el);
      return cs.display !== "none" && cs.visibility !== "hidden" && el.getBoundingClientRect().height > 0;
    };
    let bisaScroll = null;
    const semua = [...main.querySelectorAll("*")];
    for (const el of semua) {
      const cs = getComputedStyle(el);
      const oy = cs.overflowY;
      if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 4 && tampil(el)) {
        bisaScroll = { tag: el.tagName, cw: el.clientHeight, sh: el.scrollHeight };
        break;
      }
    }
    // Konten terpotong: main sendiri overflow hidden dan isinya lebih tinggi
    const csMain = getComputedStyle(main);
    const terpotong = (csMain.overflowY === "hidden" || csMain.overflow === "hidden") &&
                      main.scrollHeight > main.clientHeight + 4;
    return {
      bisaScroll,
      terpotong,
      main: { cw: main.clientHeight, sh: main.scrollHeight, oy: csMain.overflowY },
      tinggiJendela: window.innerHeight,
      judul: document.querySelector("h1")?.textContent?.trim().slice(0, 40) || null,
    };
  })()`;

  const hasil = [];
  for (const design of DESIGNS) {
    for (const h of HALAMAN[design] || []) {
      const url = `${BASE}?design=${design}#${h}`;
      await send("Page.navigate", { url });
      await sleep(4200);
      const r = await send("Runtime.evaluate", { expression: audit, returnByValue: true });
      const v = r.result?.value || {};
      hasil.push({ design, halaman: h, ...v });
    }
  }
  console.log(JSON.stringify(hasil, null, 1));
  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => { console.error("ERR", e.message); chrome.kill(); process.exit(1); });

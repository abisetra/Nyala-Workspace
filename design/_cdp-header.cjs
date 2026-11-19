// Cek header/breadcrumb halaman + screenshot (CDP).
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 400);
const OUT = process.argv[2] || "shot.png";
const URL_ = process.argv[3];

const profile = path.join(process.env.TEMP || "/tmp", "cdp-hdr-" + Date.now());
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--window-size=1500,1000", URL_,
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (p) return p;
    } catch { /* belum siap */ }
    await sleep(400);
  }
  throw new Error("target CDP tidak ditemukan");
}

(async () => {
  const t = await target();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
    setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); reject(new Error("timeout " + method)); } }, 20000);
  });
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws error")); });
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    }
  };
  await send("Page.enable");
  await send("Runtime.enable");
  const W = Number(process.env.W || 0);
  const H = Number(process.env.H || 0);
  if (W && H) await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  await sleep(10000);

  const expr = `(() => {
    const h = document.querySelector("header");
    const txt = (el) => (el ? el.innerText.replace(/\\s+/g, " ").trim() : null);
    const judul = [...document.querySelectorAll("header *")].filter(e => e.children.length === 0 && /Workspace|Dashboard|Halaman|Tunjangan|Panduan|Benefit/.test(e.textContent || "")).slice(0, 12).map(e => e.tagName + ":" + e.textContent.trim());
    return {
      hash: location.hash,
      title: document.title,
      header: txt(h),
      jejak: judul,
      h1: [...document.querySelectorAll("h1,h2")].slice(0, 6).map(e => e.innerText.trim()),
      hero: (() => { const el = document.querySelector(".halaman-hero, [data-hero]"); return el ? { tinggi: el.getBoundingClientRect().height, teks: el.innerText.replace(/\\s+/g, " ").trim().slice(0, 80) } : null; })(),
      kartu: document.querySelectorAll(".kartu-manfaat").length,
    };
  })()`;
  const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
  console.log(JSON.stringify(res.result?.value ?? res, null, 1));

  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log("saved:", OUT);
  ws.close(); chrome.kill(); process.exit(0);
})().catch((e) => { console.error("ERR:", e.message); chrome.kill(); process.exit(1); });

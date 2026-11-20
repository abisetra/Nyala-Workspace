// Automasi screenshot via CDP (Node built-in WebSocket) — untuk verifikasi
// interaksi seperti membuka dropdown profil.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 400);
const OUT = process.argv[2] || "shot.png";
const URL_ = process.argv[3];
const SCRIPT = process.argv[4] || "";

const profile = path.join(process.env.TEMP || "/tmp", "cdp-profile-" + Date.now());

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--window-size=1500,1000",
    URL_,
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTargets() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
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
  const target = await getTargets();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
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
          reject(new Error(`timeout ${method}`));
        }
      }, 20000);
    });

  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = (e) => rej(new Error("ws error"));
  });

  ws.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  };

  await send("Page.enable");
  await send("Runtime.enable");
  // Opsi: pasang cookie sesi + buka URL bertarget (TO=/path).
  if (process.env.SID && process.env.TO) {
    await send("Network.enable");
    await send("Network.setCookie", {
      name: "nyalaos_session", value: process.env.SID, domain: "localhost", path: "/",
    });
    await send("Page.navigate", { url: process.env.TO });
  }
  await send("Runtime.enable");

  // Ukuran viewport bisa diatur lewat env W/H (untuk uji responsif).
  const W = Number(process.env.W || 0);
  const H = Number(process.env.H || 0);
  if (W && H) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: W, height: H, deviceScaleFactor: 1, mobile: W < 700,
    });
  }
  await sleep(9000); // tunggu aplikasi siap

  if (SCRIPT) {
    await send("Runtime.evaluate", { expression: SCRIPT, awaitPromise: true });
    await sleep(1800);
  }

  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log("saved:", OUT);

  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => {
  console.error("ERR:", e.message);
  chrome.kill();
  process.exit(1);
});

// Cetak halaman HTML lokal menjadi PDF memakai Chrome CDP (Page.printToPDF).
// Pemakaian: node design/_cdp-pdf.cjs <url> <output.pdf> [tunggu-ms]
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9700 + Math.floor(Math.random() * 300);
const URL_ = process.argv[2];
const OUT = process.argv[3];
const TUNGGU = Number(process.argv[4] || 2500);

const profile = path.join(process.env.TEMP || "/tmp", "cdp-pdf-" + Date.now());

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--allow-file-access-from-files",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--window-size=1200,1600",
    URL_,
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 50; i += 1) {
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
  const target = await getTarget();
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
      }, 60000);
    });

  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("ws error"));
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
  await sleep(TUNGGU);

  const { data } = await send("Page.printToPDF", {
    printBackground: true,
    paperWidth: 8.27, // A4
    paperHeight: 11.69,
    marginTop: 0.7,
    marginBottom: 0.75,
    marginLeft: 0.6,
    marginRight: 0.6,
    displayHeaderFooter: true,
    headerTemplate:
      '<div style="font-size:7px;color:#8a94a3;width:100%;padding:0 12mm;font-family:Segoe UI,sans-serif;">Nyala Workspace — Panduan Pengguna</div>',
    footerTemplate:
      '<div style="font-size:7px;color:#8a94a3;width:100%;padding:0 12mm;font-family:Segoe UI,sans-serif;display:flex;justify-content:space-between;"><span>workspace.nyalanesia.id</span><span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span></div>',
    preferCSSPageSize: false,
  });

  fs.writeFileSync(OUT, Buffer.from(data, "base64"));
  console.log("pdf:", OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + " KB");

  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => {
  console.error("ERR:", e.message);
  chrome.kill();
  process.exit(1);
});

// Evaluasi ekspresi JS di halaman lalu cetak hasilnya (CDP).
const { spawn } = require("node:child_process");
const path = require("node:path");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];
const EXPR = process.argv[3];
const profile = path.join(process.env.TEMP || "/tmp", "cdp-dom-" + Date.now());
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1500,1000", URL_], { stdio: "ignore" });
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
  if (!t) throw new Error("target tidak ada");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const errs = [];
  const pend = new Map();
  const send = (m, p = {}) => new Promise((res, rej) => {
    const i = ++id;
    pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error("timeout " + m)); } }, 20000);
  });
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      errs.push("EXC: " + ((d.exception && (d.exception.description || d.exception.value)) || d.text || "").toString().slice(0, 300));
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      errs.push("ERR: " + m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    }
    if (m.id && pend.has(m.id)) {
      const { res, rej } = pend.get(m.id);
      pend.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    }
  };
  await send("Page.enable");
  await send("Runtime.enable");
  // Ukuran viewport opsional (uji scroll/ responsif).
  const W = Number(process.env.W || 0);
  const H = Number(process.env.H || 0);
  if (W && H) {
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  }
  // Opsi: pasang cookie sesi langsung lewat CDP (tanpa server statis 8099).
  if (process.env.SID && process.env.TO) {
    await send("Network.enable");
    await send("Network.setCookie", {
      name: "nyalaos_session", value: process.env.SID, domain: "localhost", path: "/",
    });
    await send("Page.navigate", { url: process.env.TO });
  }
  await sleep(Number(process.env.WAIT || 9000));
  const r = await send("Runtime.evaluate", { expression: EXPR, returnByValue: true, awaitPromise: true });
  const v = r.result?.value;
  if (process.env.LOGS) {
    console.log(JSON.stringify({ hasil: v ?? r, errs: errs.slice(0, 8) }, null, 1));
  } else {
    console.log(typeof v === "string" ? v : JSON.stringify(v ?? r, null, 1));
  }
  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => { console.error("ERR", e.message); chrome.kill(); process.exit(1); });

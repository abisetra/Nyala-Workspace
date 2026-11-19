// Uji klik nyata pada gambar bercaption "Benefit Penyala" di halaman Panduan Penyala.
const { spawn } = require("node:child_process");
const path = require("node:path");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];
const profile = path.join(process.env.TEMP || "/tmp", "cdp-gbr-" + Date.now());
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1500,1000", URL_], { stdio: "ignore" });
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
  let id = 0; const pend = new Map(); const errors = [];
  const send = (m, p = {}) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error("timeout " + m)); } }, 20000);
  });
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || "exc");
    if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  };
  await send("Page.enable"); await send("Runtime.enable");
  const evalJs = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return "EXC: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  await sleep(10000);

  const info = await evalJs(`(() => {
    const fig = [...document.querySelectorAll(".isi-halaman figure")].find(f => /Benefit Penyala/.test(f.textContent));
    const a = fig ? (fig.querySelector("a.gambar-link") || fig.querySelector("a")) : null;
    if (!a) return { ketemu: false, jumlah: document.querySelectorAll(".isi-halaman a").length };
    a.scrollIntoView({ block: "center" });
    const r = a.getBoundingClientRect();
    return { ketemu: true, href: a.getAttribute("href"), target: a.getAttribute("target"), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hash: location.hash };
  })()`);
  await sleep(500);
  if (info.ketemu) {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: info.x, y: info.y, button: "left", clickCount: 1 });
      await sleep(90);
    }
  }
  await sleep(2000);
  const hasil = await evalJs(`(() => ({
    hash: location.hash,
    judul: document.querySelector("h1")?.textContent?.trim().slice(0, 50),
    header: document.querySelector("header")?.innerText.replace(/\\s+/g, " ").trim(),
    jumlahTab: 1,
  }))()`);
  console.log(JSON.stringify({ info, hasil, errors: errors.slice(0, 4) }, null, 1));
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  require("node:fs").writeFileSync("design/_klik-gambar.png", Buffer.from(shot.data, "base64"));
  ws.close(); chrome.kill(); process.exit(0);
})().catch((e) => { console.error("ERR", e.message); chrome.kill(); process.exit(1); });

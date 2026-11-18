// Uji interaksi: buka halaman, klik elemen, lalu cetak teks halaman.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];
const KLIK = process.argv[3] || "";

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-uji-" + Date.now());
spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1500,1000", URL_], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let page;
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find((t) => t.type === "page");
      if (page) break;
    } catch {}
    await sleep(400);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pend = new Map();
  const send = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pend.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
  };
  await send("Page.enable");
  await sleep(9000);

  if (KLIK) {
    const r = await send("Runtime.evaluate", { expression: KLIK, returnByValue: true, awaitPromise: true });
    console.log("klik:", JSON.stringify(r.result?.value ?? r.result?.description ?? null));
    await sleep(1500);
  }

  const info = await send("Runtime.evaluate", {
    expression: "JSON.stringify({teks: document.body.innerText.slice(0, 500)})",
    returnByValue: true,
  });
  console.log("halaman:", info.result.value);
  process.exit(0);
})();

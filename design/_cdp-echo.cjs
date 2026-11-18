// Cek cepat: buka URL, tunggu, lalu cetak pathname + potongan teks body.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9700 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-echo-" + Date.now());
spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1400,900", URL_], { stdio: "ignore" });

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
  await sleep(8000);
  const r = await send("Runtime.evaluate", {
    expression: "JSON.stringify({klik: (()=>{const b=document.querySelector('button[title="Edit key result"]'); if(!b) return "no-btn"; b.click(); return "clicked";})(), judul: [...document.querySelectorAll("aside *, div")].filter(x=>x.textContent==="Edit key result").length, teks: document.body.innerText.slice(-700)})",
    returnByValue: true,
  });
  console.log(r.result.value);
  process.exit(0);
})();

// Klik nyata (mouse event) pada gambar bertaut di editor: tidak boleh buka tab.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-real-" + Date.now());
spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1400,950", URL_], { stdio: "ignore" });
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
  const kirim = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pend.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m.result);
      pend.delete(m.id);
    }
  };
  await new Promise((r) => (ws.onopen = r));
  await kirim("Page.enable");
  await kirim("Runtime.enable");
  await sleep(4500);

  const eval_ = async (expr) => {
    const r = await kirim("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    return r?.result?.value;
  };

  console.log("buka editor:", await eval_(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Edit halaman/i.test(x.title||'')); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1800);

  // posisi gambar
  const pos = await eval_(`(() => {
    const ed=document.querySelector('[contenteditable="true"]');
    const a=ed.querySelector('a.gambar-link') || ed.querySelector('a');
    const img=a ? a.querySelector('img') : ed.querySelector('img');
    if(!img) return null;
    img.scrollIntoView({block:'center'});
    const r=img.getBoundingClientRect();
    return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2), hash: location.hash, judul: document.title };
  })()`);
  console.log("posisi:", JSON.stringify(pos));
  if (!pos) process.exit(1);

  const targetSebelum = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter((t) => t.type === "page").length;

  await kirim("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await kirim("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(1500);

  const targetSesudah = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter((t) => t.type === "page").length;

  console.log("hasil:", await eval_(`JSON.stringify({ hash: location.hash, panel: /Ukuran gambar/.test(document.body.innerText) })`));
  console.log("jumlah tab:", targetSebelum, "->", targetSesudah);

  process.exit(0);
})();

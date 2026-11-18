// Uji drag & drop board dengan CDP Input.dispatchDragEvent (simulasi asli).
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9800 + Math.floor(Math.random() * 150);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-dnd-" + Date.now());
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

  const evalJs = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };

  // buka workspace + board
  await evalJs(`(async () => {
    for (let i=0;i<40;i++){
      const c=[...document.querySelectorAll('div[role=button]')].find(x=>(x.innerText||'').includes('Prodev & Tech'));
      if (c) { c.click(); break; }
      await new Promise(r=>setTimeout(r,400));
    }
    await new Promise(r=>setTimeout(r,3200));
    const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').trim()==='Board');
    if (b) b.click();
    await new Promise(r=>setTimeout(r,1500));
    return 'ok';
  })()`);

  // posisi kartu sumber (kolom To Do) dan kolom tujuan (In Progress)
  const info = await evalJs(`(() => {
    const kartu = [...document.querySelectorAll('div[draggable="true"]')].map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + Math.min(30, r.height/2), teks: (el.innerText||'').slice(0,40) };
    });
    const label = [...document.querySelectorAll('span,div')].find(x=>(x.innerText||'').trim()==='In Progress');
    const kolom = label.closest('div').parentElement;
    const rk = kolom.getBoundingClientRect();
    return JSON.stringify({ kartu: kartu.slice(0,3), kolom: { x: rk.x + rk.width/2, y: rk.y + 120 } });
  })()`);
  console.log("info:", info);
  const { kartu, kolom } = JSON.parse(info);
  const src = kartu[0];

  const data = {
    items: [{ mimeType: "text/plain", data: "dari-cdp" }],
    dragOperationsMask: 1,
  };

  await send("Input.dispatchDragEvent", { type: "dragEnter", x: src.x, y: src.y, data });
  await sleep(300);
  await send("Input.dispatchDragEvent", { type: "dragOver", x: kolom.x, y: kolom.y, data });
  await sleep(400);
  await send("Input.dispatchDragEvent", { type: "drop", x: kolom.x, y: kolom.y, data });
  await sleep(2500);

  const hasil = await evalJs(`JSON.stringify({ kartuPertama: (document.querySelector('div[draggable="true"]')||{}).innerText?.slice(0,60) })`);
  console.log("hasil:", hasil);
  process.exit(0);
})();

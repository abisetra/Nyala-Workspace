// Uji drag kanban dengan event mouse asli via CDP.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9900 + Math.floor(Math.random() * 90);
const URL_ = process.argv[2];
const NAMA_TASK = process.argv[3] || "";

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-kan-" + Date.now());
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

  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };

  await ev(`(async () => {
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

  const pos = await ev(`(() => {
    const kartu = [...document.querySelectorAll('div[draggable], div')].find(el => el.innerText && el.innerText.includes(${JSON.stringify(NAMA_TASK)}) && el.querySelector('button') && el.getBoundingClientRect().height < 160 && el.getBoundingClientRect().height > 40);
    if (!kartu) return "kartu-tidak-ada";
    const r = kartu.getBoundingClientRect();
    const kolomEl = document.querySelector('[data-kolom-status="in_progress"]');
    const rk = kolomEl.getBoundingClientRect();
    return JSON.stringify({ dari: { x: r.x + 40, y: r.y + 12 }, ke: { x: rk.x + rk.width / 2, y: rk.y + 150 } });
  })()`);
  console.log("pos:", pos);
  if (pos === "kartu-tidak-ada") process.exit(1);
  const { dari, ke } = JSON.parse(pos);

  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: dari.x, y: dari.y, button: "none", buttons: 0 });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: dari.x, y: dari.y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(200);
  for (let i = 1; i <= 8; i += 1) {
    const x = dari.x + ((ke.x - dari.x) * i) / 8;
    const y = dari.y + ((ke.y - dari.y) * i) / 8;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
    await sleep(90);
  }
  await sleep(300);
  const probe = await ev(`JSON.stringify({ ghost: [...document.querySelectorAll('div')].filter(d=>getComputedStyle(d).position==='fixed' && getComputedStyle(d).zIndex==='999').length, kolom: document.querySelectorAll('[data-kolom-status]').length, diTitik: (() => { const el = document.elementFromPoint(${JSON.stringify(0)}, ${JSON.stringify(0)}); return null; })() })`);
  console.log("probe:", probe);
  const probe2 = await ev(`JSON.stringify((() => { const el = document.elementFromPoint(${JSON.stringify(580)}, ${JSON.stringify(539)}); const k = el && el.closest("[data-kolom-status]"); return { tag: el && el.tagName, teks: el && (el.innerText||"").slice(0,30), kolom: k && k.getAttribute("data-kolom-status") }; })())`);
  console.log("probe2:", probe2);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: ke.x, y: ke.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(2500);

  const log = await ev(`JSON.stringify(window.__kanbanLog || [])`);
  console.log("log:", log);
  console.log("selesai");
  process.exit(0);
})();

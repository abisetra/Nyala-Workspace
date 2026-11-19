// Uji kontrol ukuran font pada editor halaman.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-font-" + Date.now());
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

  const jalankan = async (expr) => {
    const r = await kirim("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    return r?.result?.value;
  };

  console.log("buka editor:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Edit halaman/i.test(x.title||'')); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1800);

  // pilih seluruh teks paragraf pertama
  console.log("pilih teks:", await jalankan(`(() => {
    const ed=document.querySelector('[contenteditable="true"]');
    const p=[...ed.querySelectorAll('p,h2,li,div')].find(x=>x.textContent.trim().length>3);
    if(!p) return 'tidak ada teks';
    const node=p.firstChild || p;
    const r=document.createRange();
    r.setStart(node,0); r.setEnd(node, Math.min(20, node.textContent.length));
    const s=getSelection(); s.removeAllRanges(); s.addRange(r); ed.focus(); s.removeAllRanges(); s.addRange(r);
    ed.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
    return 'ok';
  })()`));
  await sleep(400);

  console.log("dropdown ada:", await jalankan(`!!document.querySelector('select[title="Ukuran font teks terpilih"]')`));
  console.log("pilih 24px:", await jalankan(`(() => {
    const sel=document.querySelector('select[title="Ukuran font teks terpilih"]');
    if(!sel) return 'tidak ada';
    const d=Object.getOwnPropertyDescriptor(sel.constructor.prototype,'value');
    d.set.call(sel,'24'); sel.dispatchEvent(new Event('change',{bubbles:true}));
    return 'ok';
  })()`));
  await sleep(700);

  console.log("hasil:", await jalankan(`(() => {
    const ed=document.querySelector('[contenteditable="true"]');
    const span=ed.querySelector('span[style*="font-size"]');
    return JSON.stringify({ adaSpan: !!span, style: span ? span.style.fontSize : '', html: ed.innerHTML.slice(0,160) });
  })()`));

  process.exit(0);
})();

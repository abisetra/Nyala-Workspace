// Uji input caption gambar di editor.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-cap-" + Date.now());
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
  console.log("klik gambar:", await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); const img=ed && ed.querySelector('img'); if(!img) return 'tidak ada gambar'; img.scrollIntoView({block:'center'}); img.click(); return 'ok'; })()`));
  await sleep(900);
  console.log("panel:", await jalankan(`/Ukuran gambar/.test(document.body.innerText)`));
  console.log("input caption:", await jalankan(`(() => { const i=[...document.querySelectorAll('input')].find(x=>/Teks keterangan gambar/.test(x.placeholder||'')); return i ? i.value : 'tidak ada'; })()`));

  console.log("isi caption:", await jalankan(`(() => {
    const i=[...document.querySelectorAll('input')].find(x=>/Teks keterangan gambar/.test(x.placeholder||''));
    if(!i) return 'tidak ada';
    const d=Object.getOwnPropertyDescriptor(i.constructor.prototype,'value');
    d.set.call(i,'Caption baru dari editor'); i.dispatchEvent(new Event('input',{bubbles:true}));
    return 'ok';
  })()`));
  await sleep(700);
  console.log("figcaption:", await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); const c=ed.querySelector('figcaption'); return c ? c.textContent : '(tidak ada)'; })()`));
  console.log("card area tulis:", await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); const parent=ed.parentElement; const cs=getComputedStyle(parent); return cs.borderRadius + ' | ' + cs.borderTopWidth; })()`));

  process.exit(0);
})();

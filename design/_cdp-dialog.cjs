// Uji dialog dalam aplikasi + mode HTML/Pratinjau pada editor halaman.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-dlg-" + Date.now());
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

  // buka editor
  console.log("buka editor:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Edit halaman/i.test(x.title||'')); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1500);

  // taruh kursor di akhir isi
  await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); if(!ed) return 'no'; ed.focus(); const r=document.createRange(); r.selectNodeContents(ed); r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r); return 'caret'; })()`);
  await sleep(300);

  // klik sisip tombol -> modal harus muncul (bukan window.prompt)
  console.log("klik tombol:", await jalankan(`(() => { const b=document.querySelector('button[title="Sisipkan tombol"]'); if(!b) return 'no-btn'; b.click(); return 'clicked'; })()`));
  await sleep(700);
  console.log("modal:", await jalankan(`document.body.innerText.includes('Sisipkan tombol') && document.body.innerText.includes('Gaya')`));

  // isi form modal
  await jalankan(`(() => {
    const set=(el,v)=>{ const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value'); d.set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true})); };
    const inputs=[...document.querySelectorAll('input')].filter(i=>i.type!=='file');
    const modal=document.body;
    const teks=modal.querySelectorAll('input');
    const label=teks[teks.length-3], url=teks[teks.length-2];
    set(label,'Buka dashboard'); set(url,'https://nyalanesia.id');
    return [label.value, url.value];
  })()`);
  await sleep(400);
  console.log("sisipkan:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/^Sisipkan$/.test(x.innerText.trim())); if(!b) return 'no-ok'; b.click(); return 'ok'; })()`));
  await sleep(900);

  console.log("hasil:", await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); return JSON.stringify({ tombol: ed ? ed.innerHTML.includes('tombol-halaman') : false, potongan: ed ? ed.innerHTML.slice(-200) : '' }); })()`));

  // mode HTML
  console.log("mode HTML:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='HTML'); if(!b) return 'no-tab'; b.click(); return 'ok'; })()`));
  await sleep(600);
  console.log("textarea HTML:", await jalankan(`(() => { const t=document.querySelector('textarea'); return t ? t.value.slice(0,80) : 'tidak ada'; })()`));

  // mode Pratinjau
  console.log("mode Pratinjau:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Pratinjau'); if(!b) return 'no-tab'; b.click(); return 'ok'; })()`));
  await sleep(600);
  console.log("render pratinjau:", await jalankan(`(() => { const el=document.querySelector('.isi-halaman'); return el ? el.innerText.slice(0,80) : 'tidak ada'; })()`));

  process.exit(0);
})();

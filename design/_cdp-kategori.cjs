// Uji kelola kategori (submenu) di Page Control.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-kat-" + Date.now());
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

  console.log("buka modal kategori:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Kategori/.test(x.innerText||'') && x.title); if(!b) return 'tombol tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1200);
  console.log("modal tampil:", await jalankan(`/Kelola kategori/.test(document.body.innerText)`));
  console.log("daftar:", await jalankan(`(() => { const t=document.body.innerText; const m=t.split('Kelola kategori (submenu)')[1]||''; return m.slice(0,200); })()`));

  // tambah kategori baru
  console.log("tambah:", await jalankan(`(() => {
    const input=[...document.querySelectorAll('input')].find(i=>/Nama kategori baru/.test(i.placeholder||''));
    if(!input) return 'input tidak ada';
    const d=Object.getOwnPropertyDescriptor(input.constructor.prototype,'value');
    d.set.call(input,'Pengumuman'); input.dispatchEvent(new Event('input',{bubbles:true}));
    const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Tambah');
    if(b) b.click();
    return 'ok';
  })()`));
  await sleep(1500);
  console.log("setelah tambah:", await jalankan(`(() => { const t=document.body.innerText; return /Pengumuman/.test(t); })()`));

  // ganti nama kategori pertama
  console.log("rename:", await jalankan(`(() => {
    const modal=[...document.querySelectorAll('div')].find(d=>/Kelola kategori/.test(d.innerText||'') && d.querySelectorAll('input').length>1);
    const inputs=[...document.querySelectorAll('input')].filter(i=>i.value && !/Nama kategori baru/.test(i.placeholder||''));
    if(!inputs.length) return 'tidak ada input';
    const el=inputs[0];
    const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value');
    d.set.call(el,'Panduan & SOP'); el.dispatchEvent(new Event('input',{bubbles:true}));
    const row=el.parentElement;
    const simpan=[...row.querySelectorAll('button')].find(b=>/Simpan nama/.test(b.title||''));
    if(!simpan) return 'tombol simpan tidak ada';
    simpan.click();
    return 'ok';
  })()`));
  await sleep(1500);
  console.log("setelah rename:", await jalankan(`(() => { const t=document.body.innerText; return JSON.stringify({sop:/Panduan & SOP/.test(t)}); })()`));

  process.exit(0);
})();

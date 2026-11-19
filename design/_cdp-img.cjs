// Uji panel ukuran gambar di editor halaman.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-img-" + Date.now());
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

  // klik gambar di area tulis
  console.log("klik gambar:", await jalankan(`(() => { const ed=document.querySelector('[contenteditable="true"]'); const img=ed && ed.querySelector('img'); if(!img) return 'tidak ada gambar'; img.scrollIntoView({block:'center'}); img.click(); return 'ok'; })()`));
  await sleep(900);

  console.log("panel:", await jalankan(`document.body.innerText.includes('Ukuran gambar')`));
  console.log("handle:", await jalankan(`!!document.querySelector('[title="Tarik untuk ubah ukuran"]')`));

  // set lebar 220 px
  console.log("set lebar:", await jalankan(`(() => {
    const inputs=[...document.querySelectorAll('input[type=number]')];
    const lebar=inputs[0]; if(!lebar) return 'tidak ada input';
    const d=Object.getOwnPropertyDescriptor(lebar.constructor.prototype,'value');
    d.set.call(lebar,'220'); lebar.dispatchEvent(new Event('input',{bubbles:true}));
    return 'ok';
  })()`));
  await sleep(700);

  console.log("hasil:", await jalankan(`(() => {
    const ed=document.querySelector('[contenteditable="true"]'); const img=ed.querySelector('img');
    return JSON.stringify({ styleW: img.style.width, styleH: img.style.height, html: ed.innerHTML.includes('width: 220px') });
  })()`));

  // preset 50%
  console.log("preset 50%:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='50%'); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(600);
  console.log("setelah preset:", await jalankan(`(() => { const img=document.querySelector('[contenteditable="true"] img'); return img.style.width + ' x ' + img.style.height; })()`));

  process.exit(0);
})();

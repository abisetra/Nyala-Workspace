// Uji halaman tersembunyi + tombol "Kembali ke post sebelumnya".
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-hide-" + Date.now());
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

  console.log("sidebar punya rahasia:", await jalankan(`/Rahasia/.test(document.body.innerText)`));
  console.log("buka halaman depan:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Halaman Depan/.test(x.innerText||'')); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1600);

  console.log("klik tautan:", await jalankan(`(() => { const a=[...document.querySelectorAll('a')].find(x=>/halaman rahasia/i.test(x.innerText||'')); if(!a) return 'tautan tidak ada'; a.click(); return 'ok'; })()`));
  await sleep(1800);

  console.log("url:", await jalankan(`location.hash`));
  console.log("isi rahasia:", await jalankan(`/Hanya lewat tautan/.test(document.body.innerText)`));
  console.log("tombol kembali:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Kembali ke post sebelumnya/i.test(x.innerText||'')); return !!b; })()`));

  console.log("klik kembali:", await jalankan(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/Kembali ke post sebelumnya/i.test(x.innerText||'')); if(!b) return 'tidak ada'; b.click(); return 'ok'; })()`));
  await sleep(1500);
  console.log("kembali ke:", await jalankan(`location.hash + ' | ' + /Halaman Depan/.test(document.body.innerText)`));

  process.exit(0);
})();

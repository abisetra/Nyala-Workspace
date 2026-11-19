// Uji tombol "Tautan" (createLink) dengan seleksi teks.
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-link-" + Date.now());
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
  const kirim = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pend.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  const jawaban = ["https://nyalanesia.id"];
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m.result);
      pend.delete(m.id);
      return;
    }
    if (m.method === "Page.javascriptDialogOpening") {
      const isi = jawaban.shift();
      await kirim("Page.handleJavaScriptDialog", {
        accept: true,
        promptText: typeof isi === "string" ? isi : undefined,
      });
    }
  };
  await new Promise((r) => (ws.onopen = r));
  await kirim("Page.enable");
  await kirim("Runtime.enable");
  await sleep(4500);

  // buka editor
  await kirim("Runtime.evaluate", {
    expression: `(() => { const b=[...document.querySelectorAll('button')].find(x=>/Edit halaman/i.test(x.title||'')); if(b) b.click(); return !!b; })()`,
  });
  await sleep(1500);

  // pilih teks "Bagian awal"
  const pilih = await kirim("Runtime.evaluate", {
    expression: `(() => {
      const ed=document.querySelector('[contenteditable="true"]');
      if(!ed) return 'no-editor';
      const target=[...ed.querySelectorAll('h2,p,li,div')].find(el=>/Bagian awal/.test(el.textContent));
      if(!target) return 'teks tidak ada';
      const r=document.createRange();
      const node=target.firstChild || target;
      r.setStart(node, 0);
      r.setEnd(node, Math.min(11, node.textContent.length));
      const s=getSelection(); s.removeAllRanges(); s.addRange(r);
      ed.focus();
      s.removeAllRanges(); s.addRange(r);
      return 'selected';
    })()`,
  });
  console.log("seleksi:", pilih?.result?.value);
  await sleep(300);

  // klik "Tautan"
  await kirim("Runtime.evaluate", {
    expression: `(() => { const b=document.querySelector('button[title="Tautan"]'); if(!b) return 'no-button'; b.click(); return 'clicked'; })()`,
  });
  await sleep(1600);

  const hasil = await kirim("Runtime.evaluate", {
    expression: `(() => { const ed=document.querySelector('[contenteditable="true"]'); return JSON.stringify({ adaTautan: ed ? /<a [^>]*href="https:\\/\\/nyalanesia.id"/.test(ed.innerHTML) : false, html: ed ? ed.innerHTML.slice(0, 220) : '' }); })()`,
  });
  console.log(hasil?.result?.value || "(kosong)");
  process.exit(0);
})();

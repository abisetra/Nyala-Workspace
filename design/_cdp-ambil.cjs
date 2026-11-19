// Ambil teks & HTML utama dari sebuah URL (Chrome headless).
const { spawn } = require("node:child_process");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];
const OUT = process.argv[3] || "design/_ambil-halaman.json";

const profile = require("node:path").join(process.env.TEMP || "/tmp", "cdp-ambil-" + Date.now());
spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1400,1000", URL_], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let page;
  for (let i = 0; i < 50; i += 1) {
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
  await sleep(7000);

  const hasil = await kirim("Runtime.evaluate", {
    expression: `(() => {
      const judul = document.title;
      const teks = document.body.innerText;
      const imgs = [...document.querySelectorAll('img')].map(i => i.src).filter(s => s.startsWith('http')).slice(0, 20);
      return JSON.stringify({ judul, teks, imgs });
    })()`,
    returnByValue: true,
  });
  const data = hasil?.result?.value ? JSON.parse(hasil.result.value) : { judul: "", teks: "", imgs: [] };
  require("node:fs").writeFileSync(OUT, JSON.stringify(data, null, 2), "utf8");
  console.log("judul:", data.judul);
  console.log("panjang teks:", (data.teks || "").length);
  console.log("gambar:", (data.imgs || []).length);
  console.log("---- cuplikan ----");
  console.log((data.teks || "").slice(0, 1500));
  process.exit(0);
})();

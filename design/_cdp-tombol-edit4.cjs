// Uji: buka dialog edit tombol, ganti URL, Simpan (tombol di dalam modal), cek hasil.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 400);
const URL_ = process.argv[2];
const OUT = process.argv[3] || "design/_pc-tombol-simpan.png";
const profile = path.join(process.env.TEMP || "/tmp", "cdp-tb4-" + Date.now());
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1500,1000", URL_], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let t = null;
  for (let i = 0; i < 40 && !t; i += 1) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      t = l.find((x) => x.type === "page" && x.webSocketDebuggerUrl);
    } catch (e) { /* belum siap */ }
    if (!t) await sleep(400);
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let id = 0;
  const pend = new Map();
  const errors = [];
  const send = (m, p = {}) => new Promise((res, rej) => {
    const i = ++id;
    pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error("timeout " + m)); } }, 20000);
  });
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || "exception");
    if (m.id && pend.has(m.id)) {
      const { res, rej } = pend.get(m.id);
      pend.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    }
  };
  await send("Page.enable");
  await send("Runtime.enable");
  const evalJs = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return "EXC: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  await sleep(10000);
  const buka = await evalJs(`(async () => {
    const tunggu = (ms) => new Promise(r => setTimeout(r, ms));
    const baris = [...document.querySelectorAll("tr, div")].filter(e => e.textContent.includes("Tunjangan Peralatan") && e.querySelector('button[title="Edit halaman"]'));
    baris[baris.length - 1].querySelector('button[title="Edit halaman"]').click();
    await tunggu(2500);
    const ed = document.querySelector('[contenteditable="true"]');
    const btn = [...ed.querySelectorAll("a.tombol-halaman")].find(a => /Lihat Detail/i.test(a.textContent));
    btn.scrollIntoView({ block: "center" });
    await tunggu(500);
    const r = btn.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), teks: btn.textContent.trim() };
  })()`);
  if (buka && buka.x) {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: buka.x, y: buka.y, button: "left", clickCount: 1 });
      await sleep(90);
    }
  }
  await sleep(900);

  const dialog = await evalJs(`(() => {
    const input = [...document.querySelectorAll("input")].find(i => i.value.startsWith("https://sites.google"));
    if (input) {
      input.focus();
      input.select();
      return { ada: true, urlLama: input.value.slice(0, 70), judulModal: document.body.innerText.includes("Edit tombol"), adaHapus: document.body.innerText.includes("Hapus tombol") };
    }
    return { ada: false };
  })()`);

  if (dialog.ada) {
    await send("Input.insertText", { text: "https://nyalanesia.id/uji-tombol" });
    await sleep(300);
    const klikSimpan = await evalJs(`(() => {
      const overlay = [...document.querySelectorAll("div")].find(d => (d.getAttribute("style") || "").includes("rgba(15, 23, 42, 0.45)"));
      if (!overlay) return "overlay tidak ada";
      const btn = [...overlay.querySelectorAll("button")].find(b => b.textContent.trim() === "Simpan");
      if (!btn) return "tombol simpan modal tidak ada";
      btn.click();
      return "klik simpan modal";
    })()`);
    await sleep(800);
    const hasil = await evalJs(`(() => {
      const ed = document.querySelector('[contenteditable="true"]');
      const btn = [...ed.querySelectorAll("a.tombol-halaman")].find(a => /Lihat Detail/i.test(a.textContent));
      return { dataHref: btn.getAttribute("data-href"), href: btn.getAttribute("href"), modalTertutup: !document.body.innerText.includes("URL tujuan"), teks: btn.textContent.trim() };
    })()`);
    console.log(JSON.stringify({ buka, dialog, klikSimpan, hasil, errors: errors.slice(0, 5) }, null, 1));
  } else {
    console.log(JSON.stringify({ buka, dialog, errors: errors.slice(0, 5) }, null, 1));
  }

  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log("saved:", OUT);
  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => { console.error("ERR", e.message); chrome.kill(); process.exit(1); });

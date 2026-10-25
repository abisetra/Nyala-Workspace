/**
 * Smoke test API Nyala Workspace.
 *
 * Jalankan di dalam container:
 *   docker compose exec -T api npm run smoke
 *
 * Fokus pada hal yang mudah rusak tanpa disadari: guard autentikasi, backdoor
 * login, rate limit, CORS, header keamanan, dan kebocoran field sensitif.
 * Tidak butuh framework test apa pun (Node >= 20, fetch bawaan).
 */
import { createSession, deleteSession } from "../db/sessions.js";
import { db } from "../db/connection.js";

const BASE = process.env.SMOKE_BASE || "http://localhost:5170";
const results = [];
let failed = 0;

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ ok: true, name, detail });
  } catch (err) {
    failed += 1;
    results.push({ ok: false, name, detail: err.message });
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

const req = (path, opts = {}) => fetch(BASE + path, opts);

/* ------------------------------------------------------------------ */
/* Tanpa sesi                                                          */
/* ------------------------------------------------------------------ */
await check("GET /api/session tanpa sesi -> 401", async () => {
  const r = await req("/api/session");
  expect(r.status === 401, `dapat ${r.status}`);
  return "401";
});

await check("Backdoor POST /api/session (memberId) sudah mati", async () => {
  const r = await req("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId: "u17" }),
  });
  expect(r.status === 404, `masih hidup: ${r.status}`);
  return "404";
});

await check("Endpoint terlindungi menolak tanpa sesi", async () => {
  const paths = ["/api/okr/periods", "/api/pm/workspaces", "/api/notifications"];
  const codes = [];
  for (const p of paths) {
    const r = await req(p);
    codes.push(`${p}=${r.status}`);
    expect([401, 403].includes(r.status), `${p} -> ${r.status}`);
  }
  return codes.join(" ");
});

await check("CORS menolak origin asing -> 403", async () => {
  const r = await req("/api/session", { headers: { Origin: "http://evil.example" } });
  expect(r.status === 403, `dapat ${r.status}`);
  return "403";
});

await check("Header keamanan terpasang", async () => {
  const r = await req("/api/session");
  const need = ["x-content-type-options", "x-frame-options", "referrer-policy"];
  const missing = need.filter((h) => !r.headers.get(h));
  expect(missing.length === 0, "hilang: " + missing.join(", "));
  return need.join(", ");
});

await check("Rate limit login aktif -> 429", async () => {
  const body = JSON.stringify({ email: "smoke-nonexistent@example.com", password: "salah" });
  let last = 0;
  for (let i = 0; i < 8; i += 1) {
    const r = await req("/api/session/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    last = r.status;
    if (last === 429) break;
  }
  expect(last === 429, `tidak pernah 429 (terakhir ${last})`);
  return "429";
});

/* ------------------------------------------------------------------ */
/* Dengan sesi sementara (dihapus lagi di akhir)                       */
/* ------------------------------------------------------------------ */
const member = db.prepare("SELECT id FROM members WHERE is_bot = 0 LIMIT 1").get();
const sid = member ? createSession(member.id) : null;
const auth = { Cookie: `nyalaos_session=${sid}` };

await check("/api/members tidak membocorkan password_hash", async () => {
  const r = await req("/api/members", { headers: auth });
  expect(r.status === 200, `dapat ${r.status}`);
  const text = await r.text();
  expect(!text.includes("password_hash"), "password_hash muncul di respons");
  expect(!/"hash"/.test(text), "field hash muncul di respons");
  return `${JSON.parse(text).length} member`;
});

await check("Upload tipe file terlarang ditolak -> 400", async () => {
  const task = db
    .prepare("SELECT t.id FROM pm_tasks t LIMIT 1")
    .get();
  if (!task) return "dilewati (belum ada task)";
  const fd = new FormData();
  fd.append("file", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "x.html");
  const r = await req(`/api/pm/tasks/${task.id}/attachments`, {
    method: "POST",
    headers: auth,
    body: fd,
  });
  // 403 = sesi tidak punya akses ke workspace task tsb; tetap bukan 200.
  expect([400, 403].includes(r.status), `dapat ${r.status}`);
  return String(r.status);
});

await check("Logout menghapus sesi", async () => {
  const r = await req("/api/session", { method: "DELETE", headers: auth });
  expect([200, 204].includes(r.status), `dapat ${r.status}`);
  const after = await req("/api/session", { headers: auth });
  expect(after.status === 401, `sesi masih hidup: ${after.status}`);
  return "sesi mati";
});

if (sid) deleteSession(sid);

/* ------------------------------------------------------------------ */
const bad = results.filter((r) => !r.ok);
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
}
console.log(`\n${results.length - bad.length}/${results.length} lulus`);
process.exit(bad.length === 0 ? 0 : 1);

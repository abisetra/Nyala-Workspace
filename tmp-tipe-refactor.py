import io, re

# ============================================================================
# 1) okr-dashboard.js: pakai modul aturan tipe bersama (hindari duplikasi)
# ============================================================================
p = "server/services/okr-dashboard.js"
s = io.open(p, encoding="utf-8").read()

# impor helper bersama
if "okr-tipe.js" not in s:
    s = s.replace('import { getActiveOKRPeriod } from "../db/settings.js";',
                  'import { getActiveOKRPeriod } from "../db/settings.js";\n'
                  'import { persenKR, tipeNormal, normalisasiKR, daftarChecklist, hariBerjalan } from "./okr-tipe.js";', 1)

# buang definisi lokal yang sekarang dipindah ke okr-tipe.js
def potong(nama_awal, penanda_akhir):
    global s
    if nama_awal in s:
        i = s.index(nama_awal)
        j = s.index(penanda_akhir, i)
        s = s[:i] + s[j:]

for awal, akhir in [
    ("const TIPE_DIDUKUNG = [", "/** Batas maksimum persen"),
    ("/** Batas maksimum persen sesuai capping_point", "/** Item checklist KR"),
    ("/** Item checklist KR (aman untuk string JSON maupun array). */", "/** Hari berjalan sejak start_date"),
    ("/** Hari berjalan sejak start_date", "/** Persen capaian KR sesuai tipe"),
    ("/** Persen capaian KR sesuai tipe", "/** Rata-rata persentase"),
]:
    potong(awal, akhir)

io.open(p, "w", encoding="utf-8").write(s)
print("okr-dashboard.js: pakai okr-tipe.js")

# ============================================================================
# 2) Migrasi data lama
# ============================================================================
p = "server/db/connection.js"
s = io.open(p, encoding="utf-8").read()
anchor = "  // Add restructure date range to okr_periods"
tambahan = '''  // Normalisasi tipe OKR lama ke tipe kanonik:
  // "Cap 100%" sebenarnya tipe Kuantitas dengan batas 100%,
  // "Biner" sebenarnya 1/0, "Kualitas" diperlakukan sebagai Kuantitas.
  for (const tabel of ["okr_key_results", "okr_yearly_key_results"]) {
    if (!cols(tabel)) continue;

    db.exec(`UPDATE ${tabel}
                SET capping_point = 'Cap 100%'
              WHERE tipe_okr = 'Cap 100%' AND (capping_point IS NULL OR capping_point = 'unlimited')`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Cap 100%'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = 'Kuantitas' WHERE tipe_okr = 'Kualitas'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = 'Biner'`);
    db.exec(`UPDATE ${tabel} SET tipe_okr = '1 Atau 0', qty_target = 1 WHERE tipe_okr = '1 atau 0'`);
  }

''' + anchor
assert anchor in s
s = s.replace(anchor, tambahan, 1)
io.open(p, "w", encoding="utf-8").write(s)
print("connection.js: migrasi tipe lama")

# ============================================================================
# 3) Route: normalisasi saat menyimpan
# ============================================================================
p = "server/routes/okr.js"
s = io.open(p, encoding="utf-8").read()

if "okr-tipe.js" not in s:
    s = s.replace('import { resolveActivePeriod, buildActiveDashboard, buildTrend } from "../services/okr-dashboard.js";',
                  'import { resolveActivePeriod, buildActiveDashboard, buildTrend } from "../services/okr-dashboard.js";\n'
                  'import { normalisasiKR } from "../services/okr-tipe.js";', 1)

# POST: normalisasi body sebelum INSERT
s = s.replace('''  router.post("/api/okr/key-results", requireOKRManage, (req, res) => {
    const {''',
'''  router.post("/api/okr/key-results", requireOKRManage, (req, res) => {
    req.body = normalisasiKR(req.body);
    const {''', 1)

# PATCH: normalisasi hanya bila tipe_okr ikut dikirim / field terkait berubah
s = s.replace('''    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);''',
'''    // Bila tipe ikut diubah, normalisasi target/hasil/capping sesuai tipe.
    if (req.body.tipe_okr !== undefined) {
      const kini = db.prepare("SELECT * FROM okr_key_results WHERE id = ?").get(req.params.id) || {};
      const gabungan = normalisasiKR({ ...kini, ...req.body });
      req.body.tipe_okr = gabungan.tipe_okr;
      req.body.capping_point = gabungan.capping_point;
      if (req.body.qty_target === undefined) req.body.qty_target = gabungan.qty_target;
      if (req.body.qty_result === undefined) req.body.qty_result = gabungan.qty_result;
    }

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);''', 1)
io.open(p, "w", encoding="utf-8").write(s)
print("okr.js: normalisasi tipe saat simpan")

p = "server/routes/okr-yearly.js"
s = io.open(p, encoding="utf-8").read()

if "okr-tipe.js" not in s:
    idx = s.rindex("import ")
    akhir = s.index("\n", idx)
    s = s[:akhir + 1] + 'import { normalisasiKR } from "../services/okr-tipe.js";\n' + s[akhir + 1:]

s = s.replace('''router.post("/api/okr-yearly/key-results", requireOKRManage, (req, res) => {
  const {''',
'''router.post("/api/okr-yearly/key-results", requireOKRManage, (req, res) => {
  req.body = normalisasiKR(req.body);
  const {''', 1)

s = s.replace('''  const allowedFields = [''',
'''  if (req.body.tipe_okr !== undefined) {
    const kini = db.prepare("SELECT * FROM okr_yearly_key_results WHERE id = ?").get(req.params.id) || {};
    const gabungan = normalisasiKR({ ...kini, ...req.body });
    req.body.tipe_okr = gabungan.tipe_okr;
    req.body.capping_point = gabungan.capping_point;
    if (req.body.qty_target === undefined) req.body.qty_target = gabungan.qty_target;
    if (req.body.qty_result === undefined) req.body.qty_result = gabungan.qty_result;
  }

  const allowedFields = [''', 1)
io.open(p, "w", encoding="utf-8").write(s)
print("okr-yearly.js: normalisasi tipe saat simpan")

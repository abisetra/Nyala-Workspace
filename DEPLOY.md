# Deploy ke VPS — workspace.nyalanesia.id

Arsitektur produksi (satu container):

```
Internet → Cloudflare → nginx aaPanel (host, TLS) → 127.0.0.1:5373 → container nyala-api
                                                                    (Express + UI statis)
```

- **Satu container** melayani API dan UI hasil build (`SERVE_CLIENT=1`).
- Container hanya mengikat `127.0.0.1:5373`, jadi tidak bisa diakses langsung
  dari internet — hanya lewat nginx host.
- **Database** `server/db/nyalaos.sqlite` dan **uploads/** di-bind-mount ke
  host, jadi data tetap ada saat container di-rebuild.

## 1. Prasyarat di VPS

- Docker + Docker Compose v2 (sudah ada di 43.159.59.72)
- nginx aaPanel menguasai port 80/443
- DNS `workspace.nyalanesia.id` → VPS (boleh via Cloudflare proxy)
- RAM tersedia minimal ±400 MB untuk container

## 2. Kirim source + database

Dari mesin lokal:

```bash
# 1) Paket source (tanpa node_modules / db / uploads)
git archive --format=tar.gz -o /tmp/nyala-src.tar.gz HEAD

# 2) Salin ke VPS
scp /tmp/nyala-src.tar.gz root@VPS:/tmp/
scp server/db/backups/deploy-*.sqlite root@VPS:/tmp/nyalaos.sqlite
```

Di VPS:

```bash
mkdir -p /opt/nyala-workspace
tar -xzf /tmp/nyala-src.tar.gz -C /opt/nyala-workspace
mkdir -p /opt/nyala-workspace/server/db/backups /opt/nyala-workspace/uploads/pm-attachments
cp /tmp/nyalaos.sqlite /opt/nyala-workspace/server/db/nyalaos.sqlite
cd /opt/nyala-workspace
chmod +x deploy/deploy-vps.sh
./deploy/deploy-vps.sh
```

## 3. Vhost nginx

```bash
cp /opt/nyala-workspace/deploy/nginx-workspace.nyalanesia.id.conf \
   /www/server/panel/vhost/nginx/workspace.nyalanesia.id.conf
mkdir -p /www/wwwroot/workspace.nyalanesia.id
nginx -t && nginx -s reload
```

## 4. Sertifikat TLS (acme.sh, sudah terpasang di VPS)

```bash
/root/.acme.sh/acme.sh --issue -d workspace.nyalanesia.id \
  -w /www/wwwroot/workspace.nyalanesia.id --keylength ec-256

mkdir -p /www/server/panel/vhost/cert/workspace.nyalanesia.id
/root/.acme.sh/acme.sh --install-cert -d workspace.nyalanesia.id --ecc \
  --key-file       /www/server/panel/vhost/cert/workspace.nyalanesia.id/privkey.pem \
  --fullchain-file /www/server/panel/vhost/cert/workspace.nyalanesia.id/fullchain.pem \
  --reloadcmd      "nginx -s reload"

cp /opt/nyala-workspace/deploy/nginx-workspace.nyalanesia.id.ssl.conf \
   /www/server/panel/vhost/nginx/workspace.nyalanesia.id.conf
nginx -t && nginx -s reload
```

Kalau Cloudflare dipasang **proxied**, set SSL/TLS mode ke *Full (strict)*.

## 5. Update versi berikutnya

Deploy tidak lagi dikirim manual lewat `scp`. Cukup lewat Git:

```bash
# deploy biasa (push ke main)
git push origin main

# rilis yang diberi tag (titik rollback)
./deploy/release.sh 2.1.1 "catatan singkat"
```

GitHub Actions yang menjalankan SSH ke VPS, `git fetch --tags`, checkout ref
yang diminta, lalu `./deploy/deploy-vps.sh`. Lihat bagian 8.

## 6. Operasional

| Kebutuhan | Perintah |
|---|---|
| Lihat log | `docker logs -f nyala-api` |
| Restart | `docker compose -f docker-compose.prod.yml restart` |
| Stop | `docker compose -f docker-compose.prod.yml down` |
| Backup DB manual | `docker exec -w /app/server nyala-api node scripts/backup-db.js --awalan manual` |
| Pulihkan DB | Pengaturan → Data & Privasi → Import (admin). Lihat §6.2. |
| Masuk container | `docker exec -it nyala-api sh` |
| Smoke test API | `docker exec -it nyala-api npm run smoke` |

### 6.1 Backup harian (wajib dipasang sekali)

`scripts/backup-db.js` membuat salinan online yang konsisten untuk mode WAL
(API backup better-sqlite3, tanpa CLI `sqlite3`), memverifikasi
`integrity_check`, mengompres `.gz`, lalu menghapus berkas di
`server/db/backups/` yang lebih tua dari 14 hari (`RETENSI_HARI`).

```bash
cd /opt/nyala-workspace
chmod +x deploy/backup-harian.sh
cp deploy/nyala-backup.service deploy/nyala-backup.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now nyala-backup.timer
systemctl start nyala-backup.service && journalctl -u nyala-backup.service -n 20
```

**Salinan ke luar VPS** (sangat disarankan — tanpa ini backup ada di disk yang
sama dengan database): pasang `rclone`, konfigurasikan tujuan, lalu isi
`/etc/default/nyala-backup`:

```bash
BACKUP_REMOTE=gdrive:nyala-backup
```

**Uji pulihkan minimal sekali per kuartal:** ambil satu `harian-*.sqlite.gz`,
`gunzip`, lalu jalankan aplikasi lokal dengan `DB_PATH=<berkas>` dan pastikan bisa
login.

### 6.2 Cara kerja restore dari UI

Restore tidak menimpa database yang sedang dipakai:
1. Berkas unggahan divalidasi (`integrity_check`, tabel inti, ada anggota).
2. DB live dicadangkan ke `backups/pre-restore-*.sqlite`.
3. Berkas disimpan sebagai `nyalaos.sqlite.restore-pending`, server mati rapi.
4. Container menyala lagi (`restart: unless-stopped`); sebelum koneksi dibuka,
   DB lama (+ `-wal/-shm`) dipindah ke `backups/replaced-*` dan berkas pending
   dipakai.

### 6.3 Auto-update via timer (dinonaktifkan)

Sejak 2.3.0 deploy **hanya** lewat GitHub Actions karena ada gerbang uji.
`deploy/auto-update.sh` kini berhenti tanpa melakukan apa pun kecuali
`AUTO_UPDATE_AKTIF=1`. Kalau timer-nya pernah dipasang, matikan:

```bash
systemctl disable --now nyala-autoupdate.timer
```

## 7. Catatan keamanan

- `ALLOWED_ORIGINS` di `docker-compose.prod.yml` hanya mengizinkan
  `https://workspace.nyalanesia.id`.
- Cookie sesi otomatis `Secure` karena `NODE_ENV=production` → domain **wajib**
  diakses lewat HTTPS.
- `TRUST_PROXY=4` dipakai agar rate limit login membaca IP asli di balik
  Cloudflare + nginx.

## 8. CI/CD — deploy dari GitHub Actions

**Status: aktif.** Sumber kebenaran rilis adalah **GitHub**, bukan lagi dual-push
ke VPS. (Bare repo `/opt/nyala-git.git` dan hook `post-receive` sudah
dinonaktifkan: `post-receive.disabled`.)

### Pemicu

| Kejadian | Hasil |
|---|---|
| `git push origin main` | deploy otomatis |
| push tag `v*` | deploy commit yang di-tag |
| Actions → *Run workflow* → isi `ref` | deploy branch/tag apa pun (**rollback**) |

### Cara kerja

0. Job **`uji`** (setiap push): `npm ci`, build klien, start server di database
   **kosong** + `scripts/fixture-uji.js`, lalu `smoke-test.js`,
   `perdin-smoke.js`, dan `keamanan-smoke.js`. Job `deploy` hanya jalan bila
   `uji` lulus. Untuk *Run workflow* manual (rollback) job `uji` dilewati.
1. Workflow `.github/workflows/deploy.yml` login SSH ke VPS memakai secret
   `VPS_SSH_KEY`, lalu di VPS:
   ```bash
   cd /opt/nyala-workspace
   git fetch --all --tags --prune
   git checkout -f --detach <ref>
   ./deploy/deploy-vps.sh
   ```
2. `deploy-vps.sh`: backup DB online (`scripts/backup-db.js --awalan predeploy`) → `docker compose -f docker-compose.prod.yml up -d --build`
   → tunggu `healthy` → cek `UI=200` & `API=401`.
3. Workflow memverifikasi dari luar (HTTPS) sebelum dianggap sukses.

### Rollback

```bash
./deploy/rollback.sh v2.0.0     # kembali ke rilis sebelumnya
./deploy/rollback.sh main       # maju lagi ke main
```

Atau: tab **Actions → Deploy ke VPS → Run workflow**, isi `ref` dengan tag lama.
Verifikasi terakhir: `v2.1.0 → v2.0.0` berhasil dalam 1m7s dan data tetap utuh.

### Kredensial yang dipakai

- **Deploy key** read-only di repo (Settings → Deploy keys) → dipakai VPS untuk
  `git fetch` lewat alias SSH `github-nyala` (`/root/.ssh/nyala_github`).
- **Secrets repo**: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (kunci
  `~/.ssh/nyala_cicd`) → dipakai Actions untuk SSH ke VPS.
- Alias SSH di VPS **wajib terpisah** dari `Host github.com`, karena host itu
  sudah dipakai deploy key proyek lain (TepatWaktu).

### Push dari mesin lain

Tidak perlu setup tambahan: karena deploy berjalan di GitHub Actions, push dari
laptop mana pun (atau lewat web GitHub) tetap memicu deploy yang sama.

Timer `nyala-autoupdate.timer` (skrip `deploy/auto-update.sh`) **tidak dipakai**
dan statusnya inactive — Actions sudah menggantikannya. Kalau suatu saat Actions
dimatikan, timer itu masih bisa dihidupkan sebagai jalur cadangan (menarik
`origin/main` tiap 2 menit).

### Yang TIDAK pernah tertimpa saat update

- `server/db/nyalaos.sqlite` + `server/db/backups/`
- `uploads/pm-attachments/`

Keduanya di-`.gitignore` **dan** di-bind-mount, jadi aman dari checkout maupun
rebuild container.

### 6.4 IP klien & `TRUST_PROXY`

Aplikasi berjalan di belakang **Cloudflare → nginx → container**. Supaya rate limit
login dan log memakai IP klien sebenarnya (bukan IP edge Cloudflare), konfigurasi
nginx untuk `workspace.nyalanesia.id` memuat:

```nginx
real_ip_header CF-Connecting-IP;
set_real_ip_from <22 rentang IP Cloudflare>;
proxy_set_header X-Forwarded-For $remote_addr;   # bukan $proxy_add_x_forwarded_for
```

Dengan begitu container hanya melihat **satu** hop tepercaya, sehingga
`TRUST_PROXY` di `docker-compose.prod.yml` diset **1**. Jangan menaikkannya: nilai
lebih besar membuat header `X-Forwarded-For` kiriman klien ikut dipercaya dan
batas percobaan login bisa diakali.

Rentang IP Cloudflare berubah sewaktu-waktu — perbarui daftar
`set_real_ip_from` bila Cloudflare menambah blok baru (sumber:
`https://www.cloudflare.com/ips-v4` dan `/ips-v6`).

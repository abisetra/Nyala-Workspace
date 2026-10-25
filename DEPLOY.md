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

```bash
# lokal: kirim source baru
git archive --format=tar.gz -o /tmp/nyala-src.tar.gz HEAD
scp /tmp/nyala-src.tar.gz root@VPS:/tmp/

# VPS: timpa source (db & uploads aman karena tidak ada di tar)
cd /opt/nyala-workspace
tar -xzf /tmp/nyala-src.tar.gz -C /opt/nyala-workspace
./deploy/deploy-vps.sh          # otomatis backup DB dulu
```

## 6. Operasional

| Kebutuhan | Perintah |
|---|---|
| Lihat log | `docker logs -f nyala-api` |
| Restart | `docker compose -f docker-compose.prod.yml restart` |
| Stop | `docker compose -f docker-compose.prod.yml down` |
| Backup DB manual | `cp server/db/nyalaos.sqlite server/db/backups/manual-$(date +%F).sqlite` |
| Masuk container | `docker exec -it nyala-api sh` |
| Smoke test API | `docker exec -it nyala-api npm run smoke` |

## 7. Catatan keamanan

- `ALLOWED_ORIGINS` di `docker-compose.prod.yml` hanya mengizinkan
  `https://workspace.nyalanesia.id`.
- Cookie sesi otomatis `Secure` karena `NODE_ENV=production` → domain **wajib**
  diakses lewat HTTPS.
- `TRUST_PROXY=4` dipakai agar rate limit login membaca IP asli di balik
  Cloudflare + nginx.

## 8. CI/CD — VPS ter-update otomatis

Ada dua cara; pilih salah satu.

### A. Push-based (GitHub Actions) — rekomendasi

File: `.github/workflows/deploy.yml`. Setiap push ke `main`, GitHub SSH ke VPS,
`git reset --hard origin/main`, lalu menjalankan `deploy/deploy-vps.sh`, dan
terakhir memverifikasi `https://workspace.nyalanesia.id` dari luar.

Tambahkan 3 secret di repo → **Settings → Secrets and variables → Actions**:

| Secret | Isi |
|---|---|
| `VPS_HOST` | `43.159.59.72` |
| `VPS_USER` | `root` |
| `VPS_SSH_KEY` | isi lengkap file `~/.ssh/nyala_cicd` (private key) |

Public key pasangannya sudah ditambahkan ke `/root/.ssh/authorized_keys` di VPS.

Prasyarat: `/opt/nyala-workspace` harus berupa **git clone** (lihat bagian B
langkah 1), bukan hasil ekstrak tar.

### B. Pull-based (systemd timer) — tanpa secret

Cocok kalau tidak mau menyimpan private key di GitHub. VPS mengecek
`origin/main` tiap 2 menit; kalau ada commit baru, otomatis build & restart.

```bash
# 1) Ubah folder deploy jadi git clone tanpa kehilangan DB & uploads
cd /opt/nyala-workspace
git init -q
git remote add origin git@github.com:USER/nyala-workspace.git
git fetch --depth=1 origin main
git reset --hard origin/main        # server/db & uploads tidak tersentuh

# 2) Pasang timer
chmod +x deploy/auto-update.sh
cp deploy/nyala-autoupdate.service deploy/nyala-autoupdate.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now nyala-autoupdate.timer

# 3) Cek
systemctl list-timers nyala-autoupdate.timer
tail -f /var/log/nyala-autoupdate.log
```

VPS butuh akses baca ke repo: tambahkan public key VPS sebagai **Deploy Key**
(read-only) di repo, atau pakai URL HTTPS untuk repo publik.

### Yang TIDAK pernah tertimpa saat update

- `server/db/nyalaos.sqlite` (+ folder `backups/`) — di-`.gitignore`
- `uploads/pm-attachments/` — di-`.gitignore`
- Keduanya juga di-bind-mount, jadi tetap ada walau container dihapus.

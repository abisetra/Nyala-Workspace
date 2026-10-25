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

**Status: aktif.** `git push` biasa langsung meng-update GitHub **dan** VPS.

Remote `origin` punya dua pushurl, jadi satu perintah mengirim ke keduanya:

```
origin  git@github-nyala:abisetra/Nyala-Workspace.git  (GitHub, private)
origin  vps-nyala:/opt/nyala-git.git                   (VPS, memicu deploy)
```

### Cara kerja

1. `git push` → objek dikirim ke GitHub dan ke bare repo `/opt/nyala-git.git` di VPS.
2. Hook `post-receive` di bare repo menjalankan:
   - `git checkout -f main` ke `/opt/nyala-workspace` (hanya file yang di-track —
     `server/db/` dan `uploads/` tidak tersentuh karena di-`.gitignore`)
   - `./deploy/deploy-vps.sh` → backup DB, build image, restart container, tunggu
     healthy, lalu cek `UI=200` & `API=401`.
3. Hasil verifikasi tampil di terminal push (lewat `remote:`), jadi kalau deploy
   gagal langsung terlihat.

Alias SSH yang dipakai (di `~/.ssh/config` mesin developer):

```
Host github-nyala      HostName github.com        IdentityFile ~/.ssh/id_ed25519_github
Host vps-nyala         HostName 43.159.59.72      IdentityFile ~/.ssh/id_ed25519_tepatwaktu
```

### Opsional: tangkap push dari mesin lain

Alur di atas hanya jalan untuk push yang dikirim dari mesin developer ini.
Kalau ingin perubahan yang di-push dari tempat lain (atau lewat web GitHub)
ikut ter-deploy, tambahkan Deploy Key lalu aktifkan timer:

1. Repo → **Settings → Deploy keys → Add deploy key** → tempel public key VPS
   (`/root/.ssh/nyala_github.pub` di VPS), biarkan read-only.
2. Di VPS:

```bash
cd /opt/nyala-workspace
git init -q && git remote add origin git@github.com:abisetra/Nyala-Workspace.git
git fetch origin main && git reset --hard origin/main
GIT_SSH_COMMAND="ssh -i /root/.ssh/nyala_github" git fetch origin   # uji akses
chmod +x deploy/auto-update.sh
cp deploy/nyala-autoupdate.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now nyala-autoupdate.timer
```

Timer mengecek `origin/main` tiap 2 menit; build hanya kalau ada commit baru.

### Yang TIDAK pernah tertimpa saat update

- `server/db/nyalaos.sqlite` + `server/db/backups/`
- `uploads/pm-attachments/`

Keduanya di-`.gitignore` **dan** di-bind-mount, jadi aman dari checkout maupun
rebuild container.

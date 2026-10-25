# Menjalankan NyalaOS v2 dengan Docker

Cara paling gampang menjalankan project ini di Windows (atau OS apa pun) tanpa
mengurus `node_modules` dan native binding.

## Kenapa Docker?

Folder `node_modules` di repo ini hasil `npm install` di mesin **Linux**, jadi
tidak bisa dipakai di Windows:

```
Error: better_sqlite3.node is not a valid Win32 application
```

Di dalam container Linux, binding native tersebut di-install ulang dan
di-compile untuk platform yang benar.

## Jalan cepat

```bash
docker compose up -d --build
```

| Layanan | URL |
| --- | --- |
| Web (Vite) | http://localhost:5373 |
| API (Express) | http://localhost:5370 |

Port host **5370** dan **5373** dipilih supaya tidak bentrok dengan project lain
di mesin ini (3000, 5040, 5141, 5236, 5432, 6379 sudah terpakai).

Login memakai akun yang sudah ada di database (`server/db/nyalaos.sqlite`).

## Perintah sehari-hari

```bash
docker compose logs -f          # lihat log server + web
docker compose logs -f api      # log backend saja
docker compose restart api      # restart backend
docker compose down             # stop
docker compose up -d            # start lagi (tanpa rebuild)
```

## Struktur

| Bagian | Keterangan |
| --- | --- |
| Image | `Dockerfile` — satu image dipakai untuk service `api` dan `web` |
| Compose | `docker-compose.yml` |
| Kode | Bind-mount `.:/app` → edit di Windows, langsung terlihat di container |
| Database | `server/db/nyalaos.sqlite` (bind-mount, **data tetap di host**) |
| Uploads | `uploads/` (bind-mount, file lama tetap aman) |
| `node_modules` | Named volume dari image — **bukan** dari host |

## Hal yang perlu diketahui

### 1. Setelah mengubah `package.json`

Named volume `node_modules` **tidak** di-seed ulang saat rebuild, jadi
dependensi baru tidak akan muncul. Reset volumenya:

```bash
docker compose down -v && docker compose up -d --build
```

`-v` hanya menghapus volume `node_modules` (anonymous), **bukan** database —
database ada di bind-mount `server/db/`, tetap utuh.

### 2. Hot reload

- **Frontend**: Vite `usePolling` aktif → HMR jalan normal.
- **Backend**: `nodemon --legacy-watch` (polling), karena fs event tidak
  sampai lewat bind mount Windows. Lihat script `dev:docker` di
  `server/package.json`.
- Kalau tetap ingin tanpa nodemon: `docker compose restart api`.

### 3. Menjalankan `npm` di dalam container

```bash
docker compose exec api npm <perintah>          # di /app/server
docker compose exec web npm <perintah>          # di /app/client
```

### 4. Backup database

Database hidup di host, jadi cukup copy filenya saat container berhenti:

```bash
docker compose stop api
cp server/db/nyalaos.sqlite server/db/backups/manual-$(date +%F).sqlite
docker compose start api
```

### 5. Jangan jalankan `npm install` di host

Kalau dijalankan di Windows, isi `server/node_modules` di host akan jadi binary
Windows — kontainer mengabaikannya (karena volume), tapi `npm run dev` di luar
Docker akan tetap rusak. Semua instalasi dependensi sebaiknya lewat container.

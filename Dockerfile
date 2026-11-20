# NyalaOS v2 — dev image (server + client dalam satu base image)
# node:20-bookworm (bukan slim) dipakai supaya toolchain build tersedia
# kalau better-sqlite3 harus dikompilasi dari source.
FROM node:20-bookworm

ENV NODE_ENV=development \
    npm_config_update_notifier=false

# Chromium dipakai server untuk mencetak raport OKR menjadi PDF yang
# identik dengan "Cetak / PDF" di halaman (font, logo, warna, tata letak).
RUN apt-get update  && apt-get install -y --no-install-recommends chromium fonts-inter fonts-dejavu-core  && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV CETAK_URL_BASE=http://127.0.0.1:5170

WORKDIR /app

# 1) Dependensi root (concurrently)
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 2) Dependensi server (better-sqlite3 native binding)
COPY server/package.json server/package-lock.json ./server/
RUN npm ci --prefix server --no-audit --no-fund

# 3) Dependensi client (vite/react)
COPY client/package.json client/package-lock.json ./client/
RUN npm ci --prefix client --no-audit --no-fund

# 4) Kode aplikasi
COPY . .

# Upload directory (bind-mounted dari host saat runtime)
RUN mkdir -p /app/uploads/pm-attachments

EXPOSE 5170 5173

CMD ["npm", "run", "dev"]

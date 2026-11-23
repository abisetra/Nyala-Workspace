#!/usr/bin/env python3
"""Pulihkan isi halaman yang kosong di produksi dari backup predeploy-2026-11-23-1449."""
import json
import sqlite3
import urllib.request
from http.cookiejar import CookieJar

BASE = "https://workspace.nyalanesia.id"
DB = ".dryrun/backup-1449.sqlite"
JUDUL = ("Device Support", "Peralatan Kerja Rutin", "Tunjangan Kacamata", "Pengajuan Kerja Lembur")

# --- login ---
jar = CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
body = json.dumps({"email": "helpdesk@nyalanesia.id", "password": "password"}).encode()
req = urllib.request.Request(
    f"{BASE}/api/session/login", data=body,
    headers={"Content-Type": "application/json", "Origin": BASE}, method="POST",
)
with opener.open(req) as r:
    print("login:", r.status)

# --- baca backup, ambil 4 halaman ---
con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
con.row_factory = sqlite3.Row
rows = con.execute(
    f"SELECT * FROM content_pages WHERE title IN ({','.join('?' * len(JUDUL))})", JUDUL
).fetchall()
print(f"halaman ditemukan di backup: {len(rows)}")

for row in rows:
    payload = {
        "title": row["title"],
        "slug": row["slug"],
        "excerpt": row["excerpt"],
        "content": row["content"] or "",
        "cover_url": row["cover_url"],
        "status": row["status"],
        "in_sidebar": bool(row["in_sidebar"]),
        "urutan": row["urutan"],
        "icon": row["icon"],
        "category": row["category"] or "",
        "attachments": json.loads(row["attachments"]) if row["attachments"] else [],
        "title_style": json.loads(row["title_style"]) if row["title_style"] else {},
    }
    req = urllib.request.Request(
        f"{BASE}/api/pages/{row['id']}", data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Origin": BASE}, method="PATCH",
    )
    try:
        with opener.open(req) as r:
            print(f"  PATCH {row['title'][:26]:28} {r.status}  isi dikirim={len(payload['content'])}")
    except urllib.error.HTTPError as e:
        print(f"  GAGAL {row['title']}: {e.code} {e.read()[:120]}")

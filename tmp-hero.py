import json, subprocess

BASE = "http://localhost:5370"
COOKIE = "Cookie: nyalaos_session=devadm"

def up(path, mime="image/png"):
    r = subprocess.run(["curl", "-s", "-H", COOKIE, "-F", f"file=@{path};type={mime}",
                        f"{BASE}/api/attachments/upload"], capture_output=True, text=True)
    return json.loads(r.stdout)["filename"]

cover = up("design/_pc-caption-viewer.png")
isi = up("design/_pc-editor.png")
print("cover:", cover, "| isi:", isi)

content = (
    "<h2>Isi halaman</h2>"
    f"<figure class=\"gambar-halaman\"><a class=\"gambar-link\" href=\"https://nyalanesia.id\" target=\"_blank\" rel=\"noreferrer\">"
    f"<img src=\"/api/attachments/{isi}\" style=\"width:320px;border-radius:10px\" /></a>"
    "<figcaption><a href=\"https://nyalanesia.id\" target=\"_blank\" rel=\"noreferrer\">Contoh gambar bertaut</a></figcaption></figure>"
    "<p>Klik gambar di editor untuk mengatur ukuran, bukan membuka tautan.</p>"
)

page = {
    "title": "Uji Hero & Gaya Judul", "slug": "uji-hero", "category": "Panduan", "icon": "🚀",
    "excerpt": "Sampul jadi background judul, judul bisa diatur gayanya.",
    "content": content, "cover_url": f"/api/attachments/{cover}",
    "status": "published", "in_sidebar": True, "urutan": 1,
    "title_style": {"size": 42, "align": "center", "color": ""},
}

r = subprocess.run(["curl", "-s", "-X", "POST", "-H", COOKIE, "-H", "Content-Type: application/json",
                    "-d", json.dumps(page), f"{BASE}/api/pages"], capture_output=True, text=True)
print("buat halaman:", r.stdout.strip())

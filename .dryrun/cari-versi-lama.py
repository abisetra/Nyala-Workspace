#!/usr/bin/env python3
"""Cari versi konten halaman yang mungkin lebih baru di WAL / sisa halaman DB."""
import re
import hashlib
import pathlib

WAL = pathlib.Path(".dryrun/salinan/nyalaos.sqlite-wal")
DB = pathlib.Path(".dryrun/salinan/nyalaos.sqlite")
SEKARANG = {
    "device-support": pathlib.Path(".dryrun/sekarang/device-support.html").read_text(),
    "peralatan-kerja-rutin": pathlib.Path(".dryrun/sekarang/peralatan-kerja-rutin.html").read_text(),
    "tunjangan-kacamata": pathlib.Path(".dryrun/sekarang/tunjangan-kacamata.html").read_text(),
    "pengajuan-kerja-lembur": pathlib.Path(".dryrun/sekarang/pengajuan-kerja-lembur.html").read_text(),
}

def runs(binary, min_len=600):
    """Ambil potongan panjang yang bisa dicetak (konten HTML tersimpan sebagai teks)."""
    teks = binary.decode("utf-8", errors="ignore")
    out = []
    for potong in re.split(r"[\x00-\x08\x0b\x0c\x0e-\x1f]+", teks):
        if len(potong) >= min_len and ("<p>" in potong or "<h2" in potong or "<ul" in potong):
            out.append(potong)
    return out

kandidat = {}
for nama, berkas in (("WAL", WAL), ("DB", DB)):
    for r in runs(berkas.read_bytes()):
        h = hashlib.md5(r.encode()).hexdigest()[:8]
        kandidat.setdefault(h, {"sumber": nama, "isi": r, "ditemukan": 0})
        kandidat[h]["ditemukan"] += 1

print(f"potongan HTML panjang di WAL/DB: {len(kandidat)}\n")

for h, k in sorted(kandidat.items(), key=lambda x: -len(x[1]["isi"])):
    isi = k["isi"]
    # cocokkan ke halaman mana (cari ciri khas awal konten sekarang)
    cocok = None
    for nama, sekarang in SEKARANG.items():
        if sekarang and sekarang[:80] in isi:
            cocok = nama
            break
    # apakah isi ini bagian dari versi yang sekarang (hasil restore)?
    bagian_dari_sekarang = any(sekarang and isi[:120] in sekarang for sekarang in SEKARANG.values())
    tanda = "BAGIAN dari versi sekarang" if bagian_dari_sekarang else "BEDA / versi lain"
    print(f"[{h}] {k['sumber']:3} {len(isi):6} char  x{k['ditemukan']}  halaman={cocok or '?'}  -> {tanda}")
    print(f"     awal: {isi[:110]!r}")
    print(f"     akhir: {isi[-90:]!r}")

#!/usr/bin/env python3
"""Bandingkan setiap versi tersimpan di WAL/DB dengan versi yang sekarang (hasil restore)."""
import pathlib

WAL = pathlib.Path(".dryrun/salinan/nyalaos.sqlite-wal").read_bytes().decode("utf-8", errors="ignore")
DB = pathlib.Path(".dryrun/salinan/nyalaos.sqlite").read_bytes().decode("utf-8", errors="ignore")

HALAMAN = {
    "Device Support": "device-support",
    "Peralatan Kerja Rutin": "peralatan-kerja-rutin",
    "Tunjangan Kacamata": "tunjangan-kacamata",
    "Pengajuan Kerja Lembur": "pengajuan-kerja-lembur",
}

def cari_semua(teks, pola):
    hasil, mulai = [], 0
    while True:
        i = teks.find(pola, mulai)
        if i < 0:
            return hasil
        hasil.append(i)
        mulai = i + 1

for judul, slug in HALAMAN.items():
    sekarang = pathlib.Path(f".dryrun/sekarang/{slug}.html").read_text()
    # awal konten (lewati pembungkus <p> pertama agar unik)
    penanda = sekarang[:90]
    print(f"\n=== {judul} ({len(sekarang)} char) ===")
    jumlah = 0
    for sumber, teks in (("WAL", WAL), ("DB", DB)):
        for pos in cari_semua(teks, penanda):
            potong = teks[pos:pos + len(sekarang) + 1200]
            # di mana mulai berbeda dari versi sekarang?
            batas = min(len(potong), len(sekarang))
            i = 0
            while i < batas and potong[i] == sekarang[i]:
                i += 1
            if i >= len(sekarang) - 5:
                status = "SAMA dengan versi sekarang"
            else:
                status = f"BERBEDA mulai char {i}"
            jumlah += 1
            print(f"  [{sumber}] offset {pos}: {status}")
            if "BERBEDA" in status:
                print(f"     versi-sekarang : ...{sekarang[max(0,i-70):i+90]!r}")
                print(f"     versi-tersimpan: ...{potong[max(0,i-70):i+90]!r}")
                ekor = potong[len(sekarang):len(sekarang)+200]
                if ekor.strip():
                    print(f"     sisa setelah akhir versi sekarang: {ekor[:160]!r}")
    if jumlah == 0:
        print("  (tidak ditemukan penanda versi utuh di WAL/DB)")

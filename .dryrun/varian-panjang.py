#!/usr/bin/env python3
"""Ukur setiap 'row image' halaman di WAL/DB: apakah ada varian dengan panjang berbeda?"""
import hashlib
import pathlib
import re

SUMBER = {
    "WAL": pathlib.Path(".dryrun/salinan/nyalaos.sqlite-wal").read_bytes(),
    "DB": pathlib.Path(".dryrun/salinan/nyalaos.sqlite").read_bytes(),
}
ID_HALAMAN = {
    "Device Support": ("pg_device_support", "device-support"),
    "Peralatan Kerja Rutin": ("pg_peralatan_kerja_rutin", "peralatan-kerja-rutin"),
    "Tunjangan Kacamata": ("pg_tunjangan_kacamata", "tunjangan-kacamata"),
    "Pengajuan Kerja Lembur": ("pg_pengajuan_kerja_lembur", "pengajuan-kerja-lembur"),
}

for judul, (pid, slug) in ID_HALAMAN.items():
    penanda = f"W{pid}{slug}".encode()
    print(f"\n=== {judul} ===")
    varian = {}
    for nama, isi in SUMBER.items():
        mulai = 0
        while True:
            i = isi.find(penanda, mulai)
            if i < 0:
                break
            mulai = i + 1
            potong = isi[i:i + 12000]
            # HTML berakhir di byte non-teks (batas halaman SQLite)
            m = re.search(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]", potong[len(penanda):])
            akhir = len(potong) if not m else len(penanda) + m.start()
            html = potong[:akhir]
            h = hashlib.md5(html).hexdigest()[:8]
            varian.setdefault(h, {"panjang": len(html), "hit": 0, "sumber": set(), "contoh": html})
            varian[h]["hit"] += 1
            varian[h]["sumber"].add(nama)
    for h, v in sorted(varian.items(), key=lambda x: -x[1]["panjang"]):
        ekor = v["contoh"][-70:].decode("utf-8", errors="replace")
        print(f"  [{h}] panjang_teks={v['panjang']:6}  muncul={v['hit']}x  sumber={','.join(sorted(v['sumber']))}")
        print(f"        ekor: ...{ekor!r}")

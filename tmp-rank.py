import io, re

p = "client/src/pages/DashboardPage.jsx"
s = io.open(p, encoding="utf-8").read()

# ---------------------------------------------------------------------------
# 1) Tukar posisi: Rangking Performa dulu, baru Progres per objective
# ---------------------------------------------------------------------------
tanda_progres = "{/* -------------------- PROGRES PER OBJECTIVE (modern) ----------------- */}"
tanda_rank = "{/* ---------------------------- RANKING ----------------------------- */}"
i_progres = s.index(tanda_progres)
i_rank = s.index(tanda_rank)
akhir_kartu = "\n      </div>\n    </div>\n  );\n}"
i_akhir = s.index(akhir_kartu, i_rank)

blok_progres = s[i_progres:i_rank]
blok_rank = s[i_rank:i_akhir]

s = s[:i_progres] + blok_rank + "\n" + blok_progres + s[i_akhir:]
print("urutan: Rangking Performa -> Progres per objective")

# ---------------------------------------------------------------------------
# 2) State & potongan halaman untuk rangking (10 per halaman)
# ---------------------------------------------------------------------------
s = s.replace(
    '  const [sortOrder, setSortOrder] = useState("desc");',
    '  const [sortOrder, setSortOrder] = useState("desc");\n'
    '  const [halRank, setHalRank] = useState(1);\n'
    '  const PER_HAL_RANK = 10;',
    1,
)

# reset halaman saat filter divisi / urutan berubah
s = s.replace(
    "  const visibleRankings = useMemo(() => {",
    "  useEffect(() => {\n    setHalRank(1);\n  }, [division, sortBy, sortOrder]);\n\n  const visibleRankings = useMemo(() => {",
    1,
)

# ---------------------------------------------------------------------------
# 3) Tampilkan hanya 10 baris + navigasi halaman
# ---------------------------------------------------------------------------
s = s.replace(
    "                  {visibleRankings.map((r, idx) => {\n"
    "                    const pct = Number(r.performance_percent || 0);\n"
    "                    const st = displayStatus(r);\n"
    "                    const medal =\n"
    "                      division === \"all\" && sortBy === \"score\" && sortOrder === \"desc\" ? idx + 1 : null;",
    "                  {rankTampil.map((r, idx) => {\n"
    "                    const pct = Number(r.performance_percent || 0);\n"
    "                    const st = displayStatus(r);\n"
    "                    const nomor = (halRank - 1) * PER_HAL_RANK + idx + 1;\n"
    "                    const medal =\n"
    "                      division === \"all\" && sortBy === \"score\" && sortOrder === \"desc\" ? nomor : null;",
    1,
)
s = s.replace("                            {medal ?? idx + 1}", "                            {medal ?? nomor}", 1)

# potongan data + jumlah halaman (dihitung setelah visibleRankings)
s = s.replace(
    "  useEffect(() => {\n    setHalRank(1);\n  }, [division, sortBy, sortOrder]);",
    "  useEffect(() => {\n    setHalRank(1);\n  }, [division, sortBy, sortOrder]);\n\n"
    "  const totalHalamanRank = Math.max(1, Math.ceil((visibleRankings?.length || 0) / 10));",
    1,
)

# karena visibleRankings dideklarasikan setelahnya, pindahkan perhitungan turunan
# ke bawahnya: potongan & total halaman dihitung dengan useMemo ringan.
s = s.replace(
    "  const totalHalamanRank = Math.max(1, Math.ceil((visibleRankings?.length || 0) / 10));",
    "",
    1,
)

# sisipkan setelah blok useMemo visibleRankings selesai
i_vr = s.index("  const visibleRankings = useMemo(() => {")
i_selesai = s.index("  }, [", i_vr)
i_selesai = s.index("\n", i_selesai) + 1
sisip = (
    "\n  const totalHalamanRank = Math.max(1, Math.ceil(visibleRankings.length / PER_HAL_RANK));\n"
    "  const rankTampil = visibleRankings.slice(\n"
    "    (halRank - 1) * PER_HAL_RANK,\n"
    "    halRank * PER_HAL_RANK\n"
    "  );\n"
)
s = s[:i_selesai] + sisip + s[i_selesai:]

# footer pagination tepat sebelum penutup kartu rangking (setelah tabel)
footer = '''            {visibleRankings.length > PER_HAL_RANK && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
                style={{ borderColor: C.line }}>
                <span className="text-[11px]" style={{ color: C.mute }}>
                  {(halRank - 1) * PER_HAL_RANK + 1}–
                  {Math.min(halRank * PER_HAL_RANK, visibleRankings.length)} dari{" "}
                  {visibleRankings.length} anggota
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setHalRank((p) => Math.max(1, p - 1))}
                    disabled={halRank <= 1}
                    className="ui-chip"
                    style={{ opacity: halRank <= 1 ? 0.45 : 1, cursor: halRank <= 1 ? "default" : "pointer" }}>
                    Sebelumnya
                  </button>
                  <span className="num px-1 text-[11px] font-bold" style={{ color: C.text }}>
                    {halRank} / {totalHalamanRank}
                  </span>
                  <button
                    onClick={() => setHalRank((p) => Math.min(totalHalamanRank, p + 1))}
                    disabled={halRank >= totalHalamanRank}
                    className="ui-chip"
                    style={{
                      opacity: halRank >= totalHalamanRank ? 0.45 : 1,
                      cursor: halRank >= totalHalamanRank ? "default" : "pointer",
                    }}>
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
'''

# sisipkan pada akhir kartu rangking: cari penutup tabel di dalam blok rank
i_rank = s.index(tanda_rank)
i_footer = s.index("        </div>\n\n      </div>\n    </div>\n  );\n}", i_rank)
# blok rank sekarang diikuti blok progres; penanda akhir kartu adalah sebelum blok progres
i_progres = s.index(tanda_progres, i_rank)
target = s.rindex("          )}\n        </div>\n", i_rank, i_progres)
s = s[:target] + "          )}\n" + footer + "        </div>\n" + s[target + len("          )}\n        </div>\n"):]

io.open(p, "w", encoding="utf-8").write(s)
print("pagination 10 baris ditambahkan")

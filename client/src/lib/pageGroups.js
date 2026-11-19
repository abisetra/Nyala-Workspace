/**
 * Kelompokkan halaman konten per kategori, mengikuti urutan kategori yang
 * diatur helpdesk (kolom `urutan` di page_categories). Kategori tanpa urutan
 * diletakkan paling akhir, lalu diurutkan menurut nama.
 */
export function kelompokHalaman(daftar = []) {
  const urutan = new Map();
  daftar.forEach((h) => {
    const nama = (h.category || "").trim() || "Tanpa kategori";
    const u = Number(h.category_urutan ?? 9999);
    if (!urutan.has(nama) || u < urutan.get(nama)) urutan.set(nama, u);
  });
  return [...urutan.keys()]
    .sort((a, b) => (urutan.get(a) - urutan.get(b)) || a.localeCompare(b))
    .map((kategori) => ({
      kategori,
      halaman: daftar.filter((h) => ((h.category || "").trim() || "Tanpa kategori") === kategori),
    }));
}

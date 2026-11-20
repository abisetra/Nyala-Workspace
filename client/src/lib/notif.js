/**
 * Pembantu notifikasi: mengurai tautan notifikasi menjadi tujuan navigasi,
 * dan membersihkan judul yang boleh memuat <b>/<strong> untuk nama pengguna.
 */

/** Skema tautan:
 *  - workspaces:<wsId>            → buka workspace
 *  - workspaces:<wsId>:task:<id>  → buka workspace + task terkait
 *  - okr:<krId>                   → OKR Monitoring + sorot KR
 *  - dm                           → halaman Direct Messages
 *  - #hash                        → langsung set hash
 */
export function uraiTautan(link) {
  const teks = String(link || "").trim();
  if (!teks) return { jenis: "tidak-ada" };

  if (teks.startsWith("#")) {
    return { jenis: "hash", hash: teks.replace(/^#/, "") };
  }

  const bagian = teks.split(":");
  if (bagian[0] === "workspaces" && bagian[1]) {
    const iTask = bagian.indexOf("task");
    return {
      jenis: bagian[iTask] ? "task" : "workspace",
      wsId: bagian[1],
      taskId: iTask >= 0 ? bagian[iTask + 1] : null,
    };
  }

  if (bagian[0] === "okr" && bagian[1]) {
    return { jenis: "okr", krId: bagian[1] };
  }

  if (teks === "dm") return { jenis: "dm" };

  // Tautan lama: /okr/monitoring (tanpa id KR) → cukup buka halaman OKR.
  if (teks.startsWith("/okr")) return { jenis: "okr", krId: null };

  // Tautan lama berbentuk path: /pm/workspace/<id> atau /workspace/<id>/tasks
  const cocok = teks.match(/\/workspace\/([\w-]+)/);
  if (cocok) return { jenis: "workspace", wsId: cocok[1] };

  return { jenis: "lain", teks };
}

/** Judul aman: escape semua HTML, lalu izinkan **tebal** (dan <b> lama). */
export function judulNotif(teks) {
  return String(teks || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/&lt;(\/?)(b|strong)&gt;/gi, "<$1$2>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
}

export const KUNCI_TASK = "nyala:buka-task";
export const KUNCI_KR = "nyala:sorot-kr";

/** Simpan tujuan detail sebelum berpindah halaman. */
export function simpanTujuan({ taskId, krId }) {
  try {
    if (taskId) sessionStorage.setItem(KUNCI_TASK, String(taskId));
    if (krId) sessionStorage.setItem(KUNCI_KR, String(krId));
  } catch {
    /* sessionStorage bisa diblokir */
  }
}

export function ambilTujuan(kunci) {
  try {
    return sessionStorage.getItem(kunci);
  } catch {
    return null;
  }
}

export function hapusTujuan(kunci) {
  try {
    sessionStorage.removeItem(kunci);
  } catch {
    /* abaikan */
  }
}

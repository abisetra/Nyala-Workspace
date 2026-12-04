/**
 * Pembantu notifikasi: mengurai tautan notifikasi menjadi tujuan navigasi,
 * dan membersihkan judul yang boleh memuat <b>/<strong> untuk nama pengguna.
 */

/** Daftar nama halaman yang bisa menjadi tujuan langsung notifikasi. */
const HALAMAN_LANGSUNG = new Set([
  "tugas-saya",
  "pengumuman",
  "dashboard",
  "divisi-saya",
  "okr",
  "raport-okr",
  "workspaces",
  "agenda",
  "kalender",
  "karyawan",
  "perdin",
  "dm",
  "settings",
  "pages",
  "whatsapp",
  "activity",
  "role-management",
]);

function idValid(nilai) {
  const s = String(nilai || "").trim();
  return s && s !== "undefined" && s !== "null" ? s : null;
}

/** Skema tautan:
 *  - pengumuman[:<id>]            → halaman Pengumuman (+ sorot pengumuman)
 *  - agenda[:<id>]                → halaman Agenda (+ buka detail agenda)
 *  - workspaces:<wsId>            → buka workspace
 *  - workspaces:<wsId>:task:<id>  → buka workspace + buka detail task
 *  - okr:<krId>                   → OKR Monitoring + sorot KR
 *  - dm                           → halaman Direct Messages
 *  - #hash                        → langsung set hash (mis. #perdin:<id>)
 *  - <halaman>                    → langsung buka halaman (dashboard, tugas-saya, kalender, dll.)
 */
export function uraiTautan(link, type = "") {
  const teks = String(link || "").trim();
  const jenisNotif = String(type || "").toLowerCase();

  // Notifikasi pengumuman lama di DB punya link "tugas-saya": sekarang menu
  // Pengumuman terbuka untuk semua user, jadi arahkan langsung ke Pengumuman.
  if (jenisNotif === "announcement") {
    const bagian = teks.replace(/^#/, "").split(":");
    const annId = bagian[0] === "pengumuman" ? idValid(bagian[1]) : null;
    return { jenis: "pengumuman", announcementId: annId };
  }

  if (teks) {
    if (teks.startsWith("#")) {
      const bersih = teks.replace(/^#/, "");
      const [induk, arg] = bersih.split(":");
      if (induk === "pengumuman") return { jenis: "pengumuman", announcementId: idValid(arg) };
      if (induk === "agenda") return { jenis: "agenda", agendaId: idValid(arg) };
      return { jenis: "hash", hash: bersih };
    }

    const bagian = teks.split(":");
    if (bagian[0] === "pengumuman") {
      return { jenis: "pengumuman", announcementId: idValid(bagian[1]) };
    }
    if (bagian[0] === "agenda") {
      return { jenis: "agenda", agendaId: idValid(bagian[1]) };
    }

    if (bagian[0] === "workspaces" && idValid(bagian[1])) {
      const iTask = bagian.indexOf("task");
      const taskId = iTask >= 0 ? idValid(bagian[iTask + 1]) : null;
      return {
        jenis: taskId ? "task" : "workspace",
        wsId: bagian[1],
        taskId,
      };
    }

    if (bagian[0] === "task" && idValid(bagian[1])) {
      return { jenis: "task-only", taskId: bagian[1] };
    }

    if (bagian[0] === "okr") {
      return { jenis: "okr", krId: idValid(bagian[1]) };
    }

    if (teks === "dm") return { jenis: "dm" };

    // Tautan lama: /okr/monitoring atau /okr/tahunan → buka OKR Monitoring.
    if (teks.startsWith("/okr")) return { jenis: "okr", krId: null };

    // Tautan lama berbentuk path: /pm/workspace/<id> atau /workspace/<id>/tasks
    const cocok = teks.match(/\/workspace\/([\w-]+)/);
    if (cocok) return { jenis: "workspace", wsId: cocok[1] };

    // Nama halaman langsung (mis. "dashboard", "tugas-saya", "kalender", "perdin")
    const tanpaSlash = teks.replace(/^\/+/, "");
    if (HALAMAN_LANGSUNG.has(tanpaSlash)) {
      return { jenis: "halaman", page: tanpaSlash };
    }
  }

  // Fallback berdasarkan tipe notifikasi bila tautan kosong/tidak dikenali
  if (jenisNotif === "agenda_invited") return { jenis: "agenda", agendaId: null };
  if (jenisNotif === "achievement") return { jenis: "halaman", page: "dashboard" };
  if (jenisNotif === "dm") return { jenis: "dm" };
  if (jenisNotif.startsWith("perdin")) return { jenis: "halaman", page: "perdin" };
  if (jenisNotif.startsWith("okr")) return { jenis: "okr", krId: null };
  if (jenisNotif.startsWith("task") || jenisNotif.startsWith("deadline") || jenisNotif.startsWith("workspace")) {
    return { jenis: "halaman", page: "workspaces" };
  }

  return teks ? { jenis: "lain", teks } : { jenis: "tidak-ada" };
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
export const KUNCI_PENGUMUMAN = "nyala:sorot-pengumuman";
export const KUNCI_AGENDA = "nyala-open-agenda-id";
export const EVENT_TUJUAN = "nyala:tujuan";

/** Simpan tujuan detail sebelum berpindah halaman, dan kabari halaman yang sudah terbuka. */
export function simpanTujuan({ taskId, krId, announcementId, announcementTitle, agendaId, agendaTitle } = {}) {
  try {
    if (taskId) sessionStorage.setItem(KUNCI_TASK, String(taskId));
    if (krId) sessionStorage.setItem(KUNCI_KR, String(krId));
    if (announcementId) {
      sessionStorage.setItem(KUNCI_PENGUMUMAN, JSON.stringify({ id: String(announcementId) }));
    } else if (announcementTitle) {
      sessionStorage.setItem(KUNCI_PENGUMUMAN, JSON.stringify({ title: String(announcementTitle) }));
    }
    if (agendaId) {
      sessionStorage.setItem(KUNCI_AGENDA, String(agendaId));
    } else if (agendaTitle) {
      sessionStorage.setItem(KUNCI_AGENDA, `title:${String(agendaTitle)}`);
    }
  } catch {
    /* sessionStorage bisa diblokir */
  }
  try {
    window.dispatchEvent(new Event(EVENT_TUJUAN));
  } catch {
    /* abaikan di non-browser */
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

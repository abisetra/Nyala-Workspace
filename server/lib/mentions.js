/**
 * Helper parsing @mention pada komentar Workspace & OKR Initiative,
 * lalu mengirimkan notifikasi in-app ke setiap anggota yang disebut.
 */

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Cari daftar member yang di-@mention di dalam `text`, lalu kirim notifikasi
 * (kecuali author sendiri, tanpa duplikasi).
 */
export function notifyMentions(db, { text, author, contextTitle, link, createNotification }) {
  const body = String(text || "").trim();
  if (!body || !body.includes("@") || typeof createNotification !== "function") return [];

  const members = db
    .prepare(
      `SELECT id, name, short
       FROM members
       WHERE is_bot = 0
         AND COALESCE(is_active, 1) = 1`
    )
    .all();

  if (!members.length) return [];

  // Kumpulkan kandidat token (nama lengkap & nama pendek), urutkan terpanjang dulu
  // agar "@Ririn Setyowati" cocok sebelum "@Ririn".
  const candidates = [];
  for (const m of members) {
    if (m.name && String(m.name).trim()) {
      candidates.push({ id: String(m.id), token: String(m.name).trim() });
    }
    if (m.short && String(m.short).trim() && String(m.short).trim().toLowerCase() !== String(m.name || "").trim().toLowerCase()) {
      candidates.push({ id: String(m.id), token: String(m.short).trim() });
    }
  }
  candidates.sort((a, b) => b.token.length - a.token.length);

  const authorId = author?.id ? String(author.id) : "";
  const matchedIds = new Set();

  for (const c of candidates) {
    if (matchedIds.has(c.id)) continue;
    const re = new RegExp(`(^|[\\s(\\[{"'])@${escapeRegex(c.token)}(?=$|[\\s.,!?;:)\\]}"'])`, "i");
    if (re.test(body)) {
      matchedIds.add(c.id);
    }
  }

  const authorName = author?.short || author?.name || "Rekan tim";
  const preview = body.length > 110 ? body.slice(0, 107) + "…" : body;
  const notified = [];

  for (const memberId of matchedIds) {
    if (authorId && memberId === authorId) continue;
    try {
      createNotification(
        memberId,
        "mention",
        "Anda disebut dalam komentar",
        `${authorName} menyebut Anda di "${contextTitle || "Tugas"}": "${preview}"`,
        link || null
      );
      notified.push(memberId);
    } catch {
      /* abaikan error notifikasi individual */
    }
  }

  return notified;
}

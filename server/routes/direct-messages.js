// Direct Messages Routes
import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { db } from "../db/connection.js";
import { namaEksternal, namaNonaktif } from "../db/members.js";
import { whatsappService } from "../services/whatsapp-service.js";

/** Akun eksternal hanya bagian dari modul Workspace: tidak bisa di-DM. */
const lawanEksternal = (conv, userId) =>
  namaEksternal([conv.user1_id === userId ? conv.user2_id : conv.user1_id]).length > 0;
const PESAN_EKSTERNAL = "Akun eksternal tidak bisa menerima Direct Message.";
import { requireAuth, requirePermission } from "../middleware/auth.js";

const router = Router();

/* ---------------------------------------------------------------------------
 * Lampiran pesan (gambar / dokumen)
 * ------------------------------------------------------------------------- */
const DM_UPLOAD_DIR = path.resolve(process.cwd(), "uploads/dm-attachments");
if (!fs.existsSync(DM_UPLOAD_DIR)) fs.mkdirSync(DM_UPLOAD_DIR, { recursive: true });

const MIME_GAMBAR_INLINE = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const DM_ALLOWED_EXT = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".csv", ".zip", ".rar", ".7z",
]);

const dmUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, DM_UPLOAD_DIR),
    filename: (req, file, cb) => {
      const unik = Date.now() + "-" + Math.random().toString(36).slice(2, 9);
      const base = path
        .basename(file.originalname || "file")
        .replace(/[^\w.\- ]+/g, "_")
        .slice(-120);
      cb(null, unik + "-" + base);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!DM_ALLOWED_EXT.has(ext)) {
      return cb(new Error("Tipe file tidak diizinkan: " + (ext || "tanpa ekstensi")));
    }
    cb(null, true);
  },
});

/* ---------------------------------------------------------------------------
 * Status pesan (receipt)
 *   delivered_at : pesan sudah sampai ke aplikasi penerima
 *   read_at      : penerima membuka percakapan (pesan tampil)
 * `is_read` lama tetap dipertahankan agar badge unread tidak berubah.
 * ------------------------------------------------------------------------- */

/** Tandai semua pesan untuk saya sebagai "delivered". */
function markDelivered(userId, conversationId = null) {
  const now = Date.now();

  // Polling memanggil fungsi ini terus-menerus; jangan menulis bila tidak ada
  // pesan baru (menghindari WAL churn + lock saat puluhan klien memantau).
  const belumTerkirim = conversationId
    ? db.prepare(
        "SELECT 1 FROM dm_messages WHERE conversation_id = ? AND sender_id != ? AND delivered_at IS NULL LIMIT 1"
      ).get(conversationId, userId)
    : db.prepare(
        `SELECT 1 FROM dm_messages WHERE sender_id != ? AND delivered_at IS NULL
           AND conversation_id IN (SELECT id FROM dm_conversations WHERE user1_id = ? OR user2_id = ?) LIMIT 1`
      ).get(userId, userId, userId);
  if (!belumTerkirim) return;

  if (conversationId) {
    db.prepare(
      `UPDATE dm_messages SET delivered_at = ?
       WHERE conversation_id = ? AND sender_id != ? AND delivered_at IS NULL`
    ).run(now, conversationId, userId);
    return;
  }
  db.prepare(
    `UPDATE dm_messages SET delivered_at = ?
     WHERE sender_id != ? AND delivered_at IS NULL
       AND conversation_id IN (
         SELECT id FROM dm_conversations WHERE user1_id = ? OR user2_id = ?
       )`
  ).run(now, userId, userId, userId);
}

/** Tandai pesan di satu percakapan sebagai delivered + dibaca. */
function markRead(userId, conversationId) {
  const now = Date.now();
  db.prepare(
    `UPDATE dm_messages
     SET delivered_at = COALESCE(delivered_at, ?), read_at = ?, is_read = 1
     WHERE conversation_id = ? AND sender_id != ? AND read_at IS NULL`
  ).run(now, now, conversationId, userId);
}

// Get all conversations for current user
router.get("/api/dm-conversations", requireAuth, requirePermission("direct_messages", "view"), (req, res) => {
  const conversations = db.prepare(`
    SELECT c.id, c.user1_id, c.user2_id, c.created_at,
      CASE
        WHEN c.user1_id = ? THEN m2.id
        ELSE m1.id
      END as participant_id,
      CASE
        WHEN c.user1_id = ? THEN m2.name
        ELSE m1.name
      END as participant_name,
      CASE
        WHEN c.user1_id = ? THEN m2.short
        ELSE m1.short
      END as participant_short,
      CASE
        WHEN c.user1_id = ? THEN m2.color
        ELSE m1.color
      END as participant_color,
      CASE
        WHEN c.user1_id = ? THEN m2.init
        ELSE m1.init
      END as participant_init,
      (
        SELECT message FROM dm_messages
        WHERE conversation_id = c.id
        ORDER BY created_at DESC
        LIMIT 1
      ) as last_message,
      (
        SELECT created_at FROM dm_messages
        WHERE conversation_id = c.id
        ORDER BY created_at DESC
        LIMIT 1
      ) as last_message_at,
      (
        SELECT COUNT(*) FROM dm_messages
        WHERE conversation_id = c.id
          AND sender_id != ?
          AND is_read = 0
      ) as unread_count
    FROM dm_conversations c
    LEFT JOIN members m1 ON c.user1_id = m1.id
    LEFT JOIN members m2 ON c.user2_id = m2.id
    WHERE c.user1_id = ? OR c.user2_id = ?
    ORDER BY last_message_at DESC
  `).all(
    req.user.id, req.user.id, req.user.id, req.user.id,
    req.user.id, req.user.id, req.user.id, req.user.id
  );

  // Aplikasi penerima sudah menerima daftar ini -> tandai delivered.
  markDelivered(req.user.id);

  res.json(conversations);
});

// Get or create conversation with another user
router.post("/api/dm-conversations", requireAuth, requirePermission("direct_messages", "send"), (req, res) => {
  const { participant_id } = req.body;

  if (participant_id === req.user.id) {
    return res.status(400).json({ error: "Cannot create conversation with yourself" });
  }
  if (namaEksternal([participant_id]).length) {
    return res.status(403).json({ error: PESAN_EKSTERNAL });
  }
  if (namaNonaktif([participant_id]).length) {
    return res.status(403).json({ error: "Karyawan berstatus nonaktif tidak dapat menerima percakapan baru." });
  }

  // Check if conversation already exists
  const existing = db.prepare(`
    SELECT id FROM dm_conversations
    WHERE (user1_id = ? AND user2_id = ?)
       OR (user1_id = ? AND user2_id = ?)
  `).get(req.user.id, participant_id, participant_id, req.user.id);

  if (existing) {
    return res.json({ id: existing.id });
  }

  // Create new conversation
  const id = "dmconv_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO dm_conversations (id, user1_id, user2_id, created_at)
    VALUES (?, ?, ?, ?)
  `).run(id, req.user.id, participant_id, now);

  res.json({ id });
});

// Get messages in a conversation
router.get("/api/dm-conversations/:id/messages", requireAuth, requirePermission("direct_messages", "view"), (req, res) => {
  // Check if user is participant
  const conversation = db.prepare(`
    SELECT * FROM dm_conversations
    WHERE id = ? AND (user1_id = ? OR user2_id = ?)
  `).get(req.params.id, req.user.id, req.user.id);

  if (!conversation) {
    return res.status(403).json({ error: "Access denied" });
  }

  // Pesan pada percakapan yang dibuka: delivered + read.
  markDelivered(req.user.id, req.params.id);
  markRead(req.user.id, req.params.id);

  const messages = db.prepare(`
    SELECT m.*,
      mem.name as sender_name,
      mem.short as sender_short,
      mem.color as sender_color
    FROM dm_messages m
    LEFT JOIN members mem ON m.sender_id = mem.id
    WHERE m.conversation_id = ?
    ORDER BY m.created_at
  `).all(req.params.id);

  res.json(messages);
});

// Kirim pesan dengan lampiran (multipart: file, conversation_id, message?)
router.post("/api/dm-attachments", requireAuth, requirePermission("direct_messages", "send"), dmUpload.single("file"), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Berkas tidak ditemukan" });

    const conversationId = req.body?.conversation_id;
    const teks = String(req.body?.message || "").trim();

    const conversation = db
      .prepare("SELECT * FROM dm_conversations WHERE id = ? AND (user1_id = ? OR user2_id = ?)")
      .get(conversationId, req.user.id, req.user.id);
    if (conversation && lawanEksternal(conversation, req.user.id)) {
      return res.status(403).json({ error: PESAN_EKSTERNAL });
    }
    if (!conversation) {
      fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: "Access denied" });
    }

    const id = "dmmsg_" + Date.now() + Math.random().toString(36).slice(2, 6);
    const now = Date.now();

    db.prepare(
      `INSERT INTO dm_messages
         (id, conversation_id, sender_id, message, created_at,
          attachment_name, attachment_original, attachment_mime, attachment_size)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      conversationId,
      req.user.id,
      teks,
      now,
      req.file.filename,
      req.file.originalname,
      req.file.mimetype,
      req.file.size
    );

    const row = db.prepare("SELECT * FROM dm_messages WHERE id = ?").get(id);
    const recipientId = conversation.user1_id === req.user.id ? conversation.user2_id : conversation.user1_id;
    whatsappService.notifyDm(req.user, recipientId, teks || `[Lampiran: ${req.file.originalname}]`);
    res.json(row);
  } catch (e) {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    console.error("[dm] gagal simpan lampiran:", e);
    res.status(500).json({ error: "Gagal mengunggah berkas" });
  }
});

// Unduh / tampilkan lampiran (hanya peserta percakapan)
router.get("/api/dm-attachments/:messageId", requireAuth, (req, res) => {
  const msg = db.prepare("SELECT * FROM dm_messages WHERE id = ?").get(req.params.messageId);
  if (!msg || !msg.attachment_name) return res.status(404).json({ error: "Berkas tidak ditemukan" });

  const conversation = db
    .prepare("SELECT * FROM dm_conversations WHERE id = ? AND (user1_id = ? OR user2_id = ?)")
    .get(msg.conversation_id, req.user.id, req.user.id);
  if (!conversation) return res.status(403).json({ error: "Access denied" });

  const filePath = path.join(DM_UPLOAD_DIR, msg.attachment_name);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Berkas hilang di server" });

  // Tipe konten ditentukan dari ekstensi berkas tersimpan, BUKAN dari MIME
  // kiriman klien (yang bisa dipalsukan, mis. "image/svg+xml" berisi skrip).
  // Hanya gambar raster yang ditampilkan inline; sisanya selalu diunduh.
  const ext = path.extname(msg.attachment_name || "").toLowerCase();
  const tipeInline = MIME_GAMBAR_INLINE[ext];
  res.setHeader("Content-Type", tipeInline || "application/octet-stream");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader(
    "Content-Disposition",
    `${tipeInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(msg.attachment_original || "berkas")}`
  );
  res.sendFile(filePath, { headers: { "Content-Type": tipeInline || "application/octet-stream" } });
});

// Send a message
router.post("/api/dm-messages", requireAuth, requirePermission("direct_messages", "send"), (req, res) => {
  const { conversation_id, message } = req.body;

  // Check if user is participant
  const conversation = db.prepare(`
    SELECT * FROM dm_conversations
    WHERE id = ? AND (user1_id = ? OR user2_id = ?)
  `).get(conversation_id, req.user.id, req.user.id);

  if (!conversation) {
    return res.status(403).json({ error: "Access denied" });
  }
  if (lawanEksternal(conversation, req.user.id)) {
    return res.status(403).json({ error: PESAN_EKSTERNAL });
  }

  const id = "dmmsg_" + Date.now() + Math.random().toString(36).slice(2, 6);
  const now = Date.now();

  db.prepare(`
    INSERT INTO dm_messages (id, conversation_id, sender_id, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, conversation_id, req.user.id, message, now);

  const recipientId = conversation.user1_id === req.user.id ? conversation.user2_id : conversation.user1_id;
  whatsappService.notifyDm(req.user, recipientId, message);

  res.json({ id });
});

// Delete a message
router.delete("/api/dm-messages/:id", requireAuth, (req, res) => {
  const message = db.prepare("SELECT * FROM dm_messages WHERE id = ?").get(req.params.id);

  if (!message || message.sender_id !== req.user.id) {
    return res.status(403).json({ error: "Access denied" });
  }

  db.prepare("DELETE FROM dm_messages WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

// Delete all messages in a conversation (for storage management)
router.delete("/api/dm-conversations/:id/messages", requireAuth, (req, res) => {
  // Check if user is participant
  const conversation = db.prepare(`
    SELECT * FROM dm_conversations
    WHERE id = ? AND (user1_id = ? OR user2_id = ?)
  `).get(req.params.id, req.user.id, req.user.id);

  if (!conversation) {
    return res.status(403).json({ error: "Access denied" });
  }

  const result = db.prepare("DELETE FROM dm_messages WHERE conversation_id = ?").run(req.params.id);
  res.json({ success: true, deleted_count: result.changes });
});

export default router;

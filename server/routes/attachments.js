import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "node:url";
import { uid } from "../utils.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// Folder uploads harus dihitung dari lokasi file ini, bukan process.cwd().
// Di produksi cwd = /app, sehingga "../uploads" menunjuk ke /uploads (ephemeral,
// di luar bind-mount) dan lampiran hilang setiap container dibuat ulang.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "..", "..", "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const EKSTENSI_DIIZINKAN = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".csv", ".zip", ".rar",
]);

function ekstensiAman(namaAsli) {
  const ext = path.extname(String(namaAsli || "")).toLowerCase();
  return EKSTENSI_DIIZINKAN.has(ext) ? ext : "";
}

// Nama berkas yang dibuat server: "<uid>-<timestamp>.<ext>". Apa pun di luar
// pola ini (mis. "..%2Fserver%2Fdb%2F...") ditolak sebelum menyentuh disk,
// sehingga parameter URL tidak bisa keluar dari folder uploads maupun masuk
// ke subfolder lampiran modul lain (pm-attachments, dm-attachments, perdin).
const POLA_NAMA_BERKAS = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9]{1,10})?$/;

export function jalurLampiran(nama) {
  const n = String(nama || "");
  if (!POLA_NAMA_BERKAS.test(n)) return null;
  const jalur = path.resolve(uploadsDir, n);
  if (path.dirname(jalur) !== path.resolve(uploadsDir)) return null;
  return jalur;
}

// Configure multer for file storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Ekstensi hanya dari daftar izin; nama asli pengguna tidak pernah ikut
    // menjadi bagian jalur berkas.
    const uniqueName = `${uid()}-${Date.now()}${ekstensiAman(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // Allow common file types
    const allowedMimes = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain",
      "text/csv",
      "application/zip",
      "application/x-rar-compressed",
    ];

    if (allowedMimes.includes(file.mimetype) && ekstensiAman(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error("File type not allowed"));
    }
  },
});

// Upload file endpoint
router.post("/api/attachments/upload", requireAuth, upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const attachment = {
    id: uid(),
    name: req.file.originalname,
    filename: req.file.filename,
    size: req.file.size,
    mimetype: req.file.mimetype,
    uploadedBy: req.user.id,
    uploadedAt: Date.now(),
  };

  res.status(201).json(attachment);
});

// Download file endpoint
router.get("/api/attachments/:filename", requireAuth, (req, res) => {
  const filePath = jalurLampiran(req.params.filename);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }

  res.download(filePath);
});

// Delete file endpoint
// Tidak ada catatan pemilik untuk berkas di folder ini (dipakai gambar
// halaman), jadi penghapusan langsung dibatasi untuk admin/helpdesk.
router.delete("/api/attachments/:filename", requireAuth, (req, res) => {
  if (!(req.user.is_admin || req.user.role === "helpdesk")) {
    return res.status(403).json({ error: "Hanya admin/helpdesk yang boleh menghapus berkas" });
  }
  const filePath = jalurLampiran(req.params.filename);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }

  try {
    fs.unlinkSync(filePath);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Failed to delete file" });
  }
});

export default router;

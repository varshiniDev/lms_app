// File uploads (study materials, assignment submissions).
// - stored under UPLOAD_DIR with a random name; the original name is kept only in the database
// - extension allow-list + size limit; files are always downloaded as attachments, never rendered inline
// - nothing in UPLOAD_DIR is publicly reachable: every download goes through a permission check
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../config/env.js";
import { ApiError, badRequest } from "./errors.js";

export const ALLOWED_EXTENSIONS = new Set([
  "pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "csv", "txt", "md", "rtf", "odt", "ods", "odp",
  "png", "jpg", "jpeg", "webp", "gif",
  "zip", "rar", "7z",
  "py", "ipynb", "js", "jsx", "ts", "tsx", "html", "css", "json", "sql", "java", "c", "cpp", "h", "cs", "php", "go", "rb", "kt", "dart", "xml", "yml", "yaml",
]);

const extOf = (name) => path.extname(name || "").slice(1).toLowerCase();

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Multer middleware for one optional file in field "file", stored under UPLOAD_DIR/<folder>/YYYY-MM/. */
export function singleUpload(folder) {
  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      try {
        const month = new Date().toISOString().slice(0, 7);
        cb(null, ensureDir(path.join(env.uploadDir, folder, month)));
      } catch (e) { cb(e); }
    },
    filename(_req, file, cb) {
      cb(null, `${crypto.randomBytes(16).toString("hex")}.${extOf(file.originalname)}`);
    },
  });
  const upload = multer({
    storage,
    limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 30 },
    fileFilter(_req, file, cb) {
      if (!ALLOWED_EXTENSIONS.has(extOf(file.originalname))) return cb(badRequest(`This file type is not allowed (.${extOf(file.originalname) || "?"}).`));
      cb(null, true);
    },
  }).single("file");

  return (req, res, next) => upload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return next(new ApiError(413, "TOO_LARGE", `The file is larger than ${env.MAX_UPLOAD_MB} MB.`));
      return next(badRequest(err.code === "LIMIT_UNEXPECTED_FILE" ? "Send the file in the field named \"file\" (one file only)." : err.message));
    }
    return next(err);
  });
}

/** Values to store for an uploaded file (path is relative to UPLOAD_DIR, with forward slashes). */
export function fileColumns(file) {
  if (!file) return null;
  return {
    filePath: path.relative(env.uploadDir, file.path).split(path.sep).join("/"),
    originalName: file.originalname.slice(0, 255),
    mimeType: (file.mimetype || "application/octet-stream").slice(0, 100),
    sizeBytes: file.size,
  };
}

const resolveStored = (rel) => {
  const full = path.resolve(env.uploadDir, rel);
  if (!full.startsWith(env.uploadDir + path.sep)) throw badRequest("Invalid file path.");
  return full;
};

/** Delete a stored file (ignores files that are already gone). */
export function removeStored(rel) {
  if (!rel) return;
  try { fs.unlinkSync(resolveStored(rel)); } catch { /* already removed */ }
}

/** Delete the file multer saved for this request (used when the database step fails). */
export function discardUpload(req) {
  if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch { /* ignore */ } }
}

/** Send a stored file as a download. */
export function sendStored(res, rel, originalName) {
  const full = resolveStored(rel);
  if (!fs.existsSync(full)) throw new ApiError(404, "NOT_FOUND", "The file is missing on the server.");
  res.setHeader("Cache-Control", "private, no-store");
  // dotfiles: "allow" - the path is built by the server (never from user input), and UPLOAD_DIR may be a dot-folder
  res.download(full, originalName || path.basename(full), { dotfiles: "allow", headers: { "Content-Type": "application/octet-stream" } });
}

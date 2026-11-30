import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { BadRequestError } from "../services/utils/errors.utils";

// Ensure uploads folder exists
const uploadDir = path.join(__dirname, "../../uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// The real type, from the file's first bytes (DO NOT trust the name or mime type)
const detectExtension = (b: Buffer): string | null => {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return ".jpg";
  if (b.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n") return ".png";
  if (
    b.subarray(0, 4).toString("latin1") === "RIFF" &&
    b.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return ".webp";
  return null;
};

// Held in memory: nothing reaches the disk until the request is validated
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
    files: 1,
  },
});

/** Runs `save` with the stored photo's filename; removes the file if it fails. */
export const withSavedPhoto = async <T>(
  file: Express.Multer.File,
  save: (filename: string) => Promise<T>,
): Promise<T> => {
  const ext = detectExtension(file.buffer);
  if (!ext) {
    throw BadRequestError("The photo must be a JPEG, PNG or WebP image");
  }

  const filename = `${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(uploadDir, filename);
  try {
    await fs.promises.writeFile(fullPath, file.buffer);
    return await save(filename);
  } catch (error) {
    await fs.promises.rm(fullPath, { force: true });
    throw error;
  }
};

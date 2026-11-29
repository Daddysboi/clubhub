/**
 * Server-side rules for bank-transfer receipts.
 *
 * The file input is public, so the browser's MIME label is only a hint. Type,
 * size and magic bytes are all checked again here before anything reaches the
 * private storage bucket. No server-only imports: tests use this directly.
 */

export const ACCEPTED_RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export type AcceptedReceiptType = (typeof ACCEPTED_RECEIPT_TYPES)[number];

/** One receipt per registration; 5 MB covers a phone photo or scanned PDF. */
export const MAX_RECEIPT_FILE_BYTES = 5 * 1024 * 1024;

export type ReceiptExtension = "jpg" | "png" | "webp" | "pdf";

export function detectReceiptExtension(bytes: Uint8Array): ReceiptExtension | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  // Adobe's signature is at byte 0 for PDFs produced by normal tools.
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") {
    return "pdf";
  }
  return null;
}

export function contentTypeForReceipt(ext: ReceiptExtension): AcceptedReceiptType {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "pdf") return "application/pdf";
  return "image/jpeg";
}

/** Human-readable rejection reason, or null when the file may be uploaded. */
export function receiptFileError(file: { name: string; type: string; size: number }): string | null {
  if (!ACCEPTED_RECEIPT_TYPES.includes(file.type as AcceptedReceiptType)) {
    return `${file.name}: upload a JPG, PNG, WebP or PDF receipt.`;
  }
  if (file.size === 0) return `${file.name}: this file is empty.`;
  if (file.size > MAX_RECEIPT_FILE_BYTES) {
    return `${file.name}: larger than 5 MB. Upload a smaller photo or scan.`;
  }
  return null;
}

/** The exact accept list shared by the browser input and the server validator. */
export const RECEIPT_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf";

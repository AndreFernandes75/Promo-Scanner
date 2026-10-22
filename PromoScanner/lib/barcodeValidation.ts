/**
 * Strict 1D Barcode validator.
 * Rejects QR codes, 2D matrix codes, URLs, text strings, and malformed inputs.
 * Only accepts valid numeric retail barcodes (EAN-8, EAN-13, UPC-A, UPC-E, ITF-14, etc.)
 */

// Supported 1D barcode types for Expo CameraView barcodeScannerSettings
export const ALLOWED_1D_BARCODE_TYPES = [
  'ean13',
  'ean8',
  'code128',
  'code39',
  'upc_a',
  'upc_e',
  'itf14',
  'codabar',
] as const;

/**
 * Sanitizes and strips common 1D scanner wrapper characters (Code 39 asterisks, AIM symbology IDs, control characters).
 */
export function sanitizeBarcode(rawData: string | null | undefined): string {
  if (!rawData) return "";
  let clean = String(rawData).trim();
  // Strip control characters & null bytes
  clean = clean.replace(/[\x00-\x1F\x7F-\x9F]/g, "");
  // Strip Code 39 start/stop asterisks (e.g. *6816827* -> 6816827)
  clean = clean.replace(/^\*+|\*+$/g, "");
  // Strip AIM Symbology Identifier (e.g. ]A0, ]C0, ]E0)
  clean = clean.replace(/^\][A-Za-z0-9]{2}/, "");
  return clean.trim();
}

/**
 * Returns true if the scanned string is strictly a 1D retail barcode (numeric, length 6-14).
 * Explicitly rejects QR codes, URLs, delimiters, and alphanumeric strings.
 */
export function isStrict1DBarcode(data: string | null | undefined): boolean {
  if (!data) return false;
  const clean = sanitizeBarcode(data);

  // Reject URLs or URI schemes
  if (
    clean.includes("http://") ||
    clean.includes("https://") ||
    clean.includes("www.") ||
    clean.includes("://")
  ) {
    return false;
  }

  // Reject QR code delimiters or symbols
  if (/[\/;,:|{}\[\]\\^~?=&%#<>"\s]/.test(clean)) {
    return false;
  }

  // Reject any alphabetic characters (retail product barcodes in supermarkets are purely numeric)
  if (/[a-zA-Z]/.test(clean)) {
    return false;
  }

  // Must consist exclusively of digits
  if (!/^\d+$/.test(clean)) {
    return false;
  }

  // Retail 1D barcodes range from 6 digits (UPC-E/CNP/internal code) up to 14 digits (ITF-14 / GTIN-14)
  if (clean.length < 6 || clean.length > 14) {
    return false;
  }

  return true;
}

/**
 * Sanitizes and validates a scanned code. Returns clean numeric barcode or null if invalid/QR.
 */
export function cleanAndValidateBarcode(rawData: string | null | undefined): string | null {
  if (!rawData) return null;
  const clean = sanitizeBarcode(rawData);
  if (isStrict1DBarcode(clean)) {
    return clean;
  }
  return null;
}

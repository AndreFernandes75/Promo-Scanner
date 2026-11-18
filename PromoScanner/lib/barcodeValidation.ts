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
 * Checks if a symbology type or payload corresponds to a QR code or 2D matrix barcode.
 * Handles Android MLKit integer constants, iOS string identifiers, and content heuristics.
 */
export function isQrOr2DCode(type: any, data: string | null | undefined): boolean {
  // 1. Camera symbology check
  if (type !== undefined && type !== null) {
    if (typeof type === "number") {
      // Android MLKit 2D format constants:
      // FORMAT_QR_CODE = 256, FORMAT_DATA_MATRIX = 16, FORMAT_AZTEC = 4096, FORMAT_PDF417 = 2048
      if (type === 256 || type === 16 || type === 4096 || type === 2048) {
        return true;
      }
    }
    const typeStr = String(type).trim().toLowerCase();
    if (
      typeStr.includes("qr") ||
      typeStr.includes("matrix") ||
      typeStr.includes("aztec") ||
      typeStr.includes("pdf417") ||
      typeStr === "256" ||
      typeStr === "16" ||
      typeStr === "4096" ||
      typeStr === "2048"
    ) {
      return true;
    }
  }

  // 2. Data payload heuristics
  if (data) {
    const raw = String(data).trim();

    // URLs and web protocols
    if (
      raw.includes("http://") ||
      raw.includes("https://") ||
      raw.includes("www.") ||
      raw.includes("://") ||
      raw.startsWith("tel:") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("smsto:") ||
      raw.startsWith("geo:") ||
      raw.startsWith("wifi:") ||
      raw.startsWith("WIFI:")
    ) {
      return true;
    }

    // Common QR code delimiters and parameters
    if (/[\/?=&%#@|\\^~<>]/.test(raw)) {
      return true;
    }

    // GS1 Digital Link, 2D Application Identifiers or AIM prefixes
    if (
      raw.includes("id.gs1.org") ||
      /^\(01\)/.test(raw) ||
      /^\][QqDd]/.test(raw)
    ) {
      return true;
    }

    // If it contains alphabetic characters, it cannot be a standard retail barcode
    if (/[a-zA-Z]/.test(raw)) {
      return true;
    }
  }

  return false;
}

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
  if (isQrOr2DCode(undefined, data)) return false;

  const clean = sanitizeBarcode(data);

  // Must consist exclusively of digits
  if (!/^\d+$/.test(clean)) {
    return false;
  }

  // Retail 1D barcodes range from 6 digits (UPC-E/CNP/internal code) up to 14 digits (ITF-14 / GTIN-14)
  if (clean.length < 6 || clean.length > 14) {
    return false;
  }

  // Reject dummy repeating digits (e.g. 00000000, 11111111)
  if (/^(\d)\1{5,}$/.test(clean)) {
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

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
 * Returns true if the scanned string is strictly a 1D retail barcode (numeric, length 6-14).
 * Explicitly rejects QR codes, URLs, delimiters, and alphanumeric strings.
 */
export function isStrict1DBarcode(data: string | null | undefined): boolean {
  if (!data) return false;
  const clean = String(data).trim();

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

  // Retail 1D barcodes range from 6 digits (UPC-E/internal code) up to 14 digits (ITF-14 / GTIN-14)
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
  const clean = String(rawData).trim();
  if (isStrict1DBarcode(clean)) {
    return clean;
  }
  return null;
}

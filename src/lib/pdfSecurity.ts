import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlreadyEncryptedError,
  encryptPDF,
  PasswordEncodingError,
  type EncryptPDFOptions,
} from '@pdfsmaller/pdf-encrypt';
import { decryptPDF, isEncrypted } from '@pdfsmaller/pdf-decrypt';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface PdfSecurityInfo {
  encrypted: boolean;
  algorithm?: 'AES-256' | 'RC4';
  version?: number;
  revision?: number;
  keyLength?: number;
}

export interface ProtectionVerification {
  algorithm: string;
  version?: number;
  revision?: number;
  keyLength?: number;
  pageCount: number;
  rejectedWithoutPassword: boolean;
  openedWithPassword: boolean;
}

export async function inspectPdfSecurity(buffer: ArrayBuffer): Promise<PdfSecurityInfo> {
  const bytes = new Uint8Array(buffer).slice();
  return isEncrypted(bytes);
}

async function openPdfWithOptionalPassword(
  bytes: Uint8Array,
  password?: string
): Promise<{ pageCount: number; firstThumbUrl: string | null }> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    ...(password !== undefined ? { password } : {}),
  });
  let doc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    doc = await loadingTask.promise;
    const pageCount = doc.numPages;
    let firstThumbUrl: string | null = null;
    try {
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 280 / Math.max(1, vp.width));
      const scaled = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(scaled.width));
      canvas.height = Math.max(1, Math.floor(scaled.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: scaled }).promise;
        firstThumbUrl = canvas.toDataURL('image/jpeg', 0.8);
      }
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    } catch {
      // Preview rendering failure does not invalidate open verification
    }
    return { pageCount, firstThumbUrl };
  } finally {
    if (doc) {
      try {
        await doc.cleanup();
      } catch {
        // ignore
      }
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }
}

export async function verifyPdfAccess(
  bytes: Uint8Array,
  password: string
): Promise<{ valid: boolean; pageCount?: number; firstThumbUrl?: string | null; reason?: string }> {
  try {
    const info = await openPdfWithOptionalPassword(bytes, password);
    return { valid: true, pageCount: info.pageCount, firstThumbUrl: info.firstThumbUrl };
  } catch (err: unknown) {
    const e = err as { name?: string; code?: number; message?: string };
    if (e?.name === 'PasswordException') {
      return { valid: false, reason: 'Incorrect password.' };
    }
    return { valid: false, reason: e?.message || 'Could not open PDF with this password.' };
  }
}

export async function protectPdfAes256(
  sourceBuffer: ArrayBuffer,
  userPassword: string,
  options: {
    ownerPassword?: string;
    allowPrinting: boolean;
    allowCopying: boolean;
    allowModifying: boolean;
    allowAnnotating: boolean;
  }
): Promise<{ blob: Blob; bytes: Uint8Array; verification: ProtectionVerification }> {
  const inputBytes = new Uint8Array(sourceBuffer).slice();

  // 1. Refuse already-encrypted PDFs instead of double-encrypting blindly
  const existing = await isEncrypted(inputBytes);
  if (existing.encrypted) {
    throw new AlreadyEncryptedError('This PDF is already password-protected. Remove its password first.');
  }

  // 2. Read original page count for integrity verification
  const original = await openPdfWithOptionalPassword(inputBytes);

  // 3. Apply real PDF 2.0 AES-256 (V=5, R=6) encryption
  const encOptions: EncryptPDFOptions = {
    algorithm: 'AES-256',
    ownerPassword: options.ownerPassword || userPassword,
    allowPrinting: options.allowPrinting,
    allowHighQualityPrint: options.allowPrinting,
    allowCopying: options.allowCopying,
    allowExtraction: options.allowCopying,
    allowModifying: options.allowModifying,
    allowAssembly: options.allowModifying,
    allowAnnotating: options.allowAnnotating,
    allowFillingForms: options.allowAnnotating,
  };

  let encryptedBytes: Uint8Array;
  try {
    encryptedBytes = await encryptPDF(inputBytes, userPassword, encOptions);
  } catch (err) {
    if (err instanceof PasswordEncodingError) {
      throw new Error(`Password contains unsupported characters (${err.code}). Please try standard letters, numbers, or symbols.`);
    }
    throw err;
  }

  // 4. Verify encryption dictionary is truly present & AES-256
  const check = await isEncrypted(encryptedBytes);
  if (!check.encrypted || check.algorithm !== 'AES-256') {
    throw new Error('Encryption verification failed: output PDF is not properly AES-256 encrypted.');
  }

  // 5. Verify opening WITHOUT password is strictly rejected by PDF.js
  let rejectedWithoutPassword = false;
  try {
    await openPdfWithOptionalPassword(encryptedBytes);
  } catch (err: unknown) {
    const e = err as { name?: string };
    if (e?.name === 'PasswordException') {
      rejectedWithoutPassword = true;
    } else {
      throw new Error('Protected PDF failed structure verification.');
    }
  }
  if (!rejectedWithoutPassword) {
    throw new Error('Encryption check failed: protected PDF unexpectedly opened without a password.');
  }

  // 6. Verify opening WITH password succeeds and preserves every page
  const reopened = await openPdfWithOptionalPassword(encryptedBytes, userPassword);
  if (reopened.pageCount !== original.pageCount) {
    throw new Error(
      `Page count mismatch after encryption (expected ${original.pageCount}, got ${reopened.pageCount}).`
    );
  }

  const outCopy = encryptedBytes.slice();
  const blob = new Blob([outCopy.buffer as ArrayBuffer], { type: 'application/pdf' });

  return {
    blob,
    bytes: outCopy,
    verification: {
      algorithm: check.algorithm,
      version: check.version,
      revision: check.revision,
      keyLength: check.keyLength,
      pageCount: reopened.pageCount,
      rejectedWithoutPassword: true,
      openedWithPassword: true,
    },
  };
}

export async function unlockProtectedPdf(
  sourceBuffer: ArrayBuffer,
  password: string
): Promise<{ blob: Blob; pageCount: number; firstThumbUrl: string | null }> {
  const inputBytes = new Uint8Array(sourceBuffer).slice();

  const status = await isEncrypted(inputBytes);
  if (!status.encrypted) {
    throw new Error('This PDF is not password-protected.');
  }

  // Decrypt using @pdfsmaller/pdf-decrypt (validates password internally)
  const decryptedBytes = await decryptPDF(inputBytes, password);

  // Confirm encryption dictionary is removed
  const after = await isEncrypted(decryptedBytes);
  if (after.encrypted) {
    throw new Error('Decryption verification failed: output PDF is still encrypted.');
  }

  // Reopen unlocked PDF with NO password to guarantee pages & content are intact
  const verified = await openPdfWithOptionalPassword(decryptedBytes);

  const outCopy = decryptedBytes.slice();
  return {
    blob: new Blob([outCopy.buffer as ArrayBuffer], { type: 'application/pdf' }),
    pageCount: verified.pageCount,
    firstThumbUrl: verified.firstThumbUrl,
  };
}

export { AlreadyEncryptedError, PasswordEncodingError };

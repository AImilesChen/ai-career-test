export const RESUME_MAX_BYTES = 10 * 1024 * 1024;
export const RESUME_DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type ResumeKind = 'pdf' | 'docx';
export type UploadInspection = { kind: ResumeKind; detectedMime: string };

function hasPrefix(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

export function assertCanonicalResumePath(path: string): void {
  if (!path.startsWith('/v1/resume/')) throw new Error('Noncanonical resume endpoint. Use /v1/resume/* nested routes.');
}

export function inspectResumeUpload(name: string, declaredMime: string, header: Uint8Array, size: number): UploadInspection {
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('The file is empty.');
  if (size > RESUME_MAX_BYTES) throw new Error('The file must be 10 MB or smaller.');
  const extension = name.trim().toLowerCase().split('.').pop();
  if (extension === 'pdf') {
    if (declaredMime !== 'application/pdf') throw new Error('PDF MIME type is required.');
    if (!hasPrefix(header, [0x25, 0x50, 0x44, 0x46, 0x2d])) throw new Error('PDF magic bytes are invalid.');
    return { kind: 'pdf', detectedMime: 'application/pdf' };
  }
  if (extension === 'docx') {
    if (declaredMime !== RESUME_DOCX_MIME) throw new Error('DOCX MIME type is required.');
    if (!hasPrefix(header, [0x50, 0x4b, 0x03, 0x04])) throw new Error('DOCX magic bytes are invalid.');
    return { kind: 'docx', detectedMime: RESUME_DOCX_MIME };
  }
  throw new Error('Choose a PDF or DOCX file.');
}

export function isTerminalResumeState(status: string | undefined): boolean {
  return ['deleted', 'revoked', 'quota_exhausted', 'entitlement_revoked', 'expired'].includes(status || '');
}

export function validateExportHandle(url: string, appOrigin: string, expiresAt: string, now = Date.now()): boolean {
  try {
    const handle = new URL(url);
    const origin = new URL(appOrigin).origin;
    const expires = Date.parse(expiresAt);
    return handle.protocol === 'https:' && handle.origin === origin && handle.pathname.startsWith('/v1/resume/exports/') && Number.isFinite(expires) && expires > now;
  } catch {
    return false;
  }
}

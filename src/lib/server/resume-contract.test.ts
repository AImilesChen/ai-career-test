import { describe, expect, it } from 'vitest';
import { RESUME_MAX_BYTES, assertCanonicalResumePath, inspectResumeUpload, isTerminalResumeState, validateExportHandle } from './resume-contract';

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

describe('canonical resume server contract', () => {
  it('only accepts canonical nested /v1/resume routes', () => {
    expect(() => assertCanonicalResumePath('/v1/resume/uploads')).not.toThrow();
    expect(() => assertCanonicalResumePath('/v1/resume-scans')).toThrow(/noncanonical/i);
  });
  it('rejects MIME spoofing, bad magic bytes, and oversized uploads', () => {
    expect(inspectResumeUpload('resume.pdf', 'application/pdf', pdf, pdf.length)).toMatchObject({ kind: 'pdf' });
    expect(() => inspectResumeUpload('resume.pdf', 'application/pdf', docx, docx.length)).toThrow(/magic/i);
    expect(() => inspectResumeUpload('resume.pdf', 'text/plain', pdf, pdf.length)).toThrow(/MIME/i);
    expect(() => inspectResumeUpload('resume.pdf', 'application/pdf', pdf, RESUME_MAX_BYTES + 1)).toThrow(/10 MB/i);
  });
  it('rejects terminal resource states before content rendering', () => {
    expect(isTerminalResumeState('deleted')).toBe(true);
    expect(isTerminalResumeState('revoked')).toBe(true);
    expect(isTerminalResumeState('quota_exhausted')).toBe(true);
    expect(isTerminalResumeState('jd_mapped_result')).toBe(false);
  });
  it('only accepts same-origin, current, application-authorized export handles', () => {
    expect(validateExportHandle('https://app.example/v1/resume/exports/e/download', 'https://app.example', '2999-01-01T00:00:00.000Z')).toBe(true);
    expect(validateExportHandle('https://evil.example/download', 'https://app.example', '2999-01-01T00:00:00.000Z')).toBe(false);
    expect(validateExportHandle('data:text/plain,unsafe', 'https://app.example', '2999-01-01T00:00:00.000Z')).toBe(false);
    expect(validateExportHandle('https://app.example/download', 'https://app.example', '2000-01-01T00:00:00.000Z')).toBe(false);
  });
});

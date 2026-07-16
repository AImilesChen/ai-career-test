import { describe, it, expect } from 'vitest';
import { signDownloadToken, verifyDownloadToken } from '@/lib/server/reports';

describe('download tokens', () => {
  const secret = 'a'.repeat(32);

  it('signs and verifies', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.md', secret);
    const verified = await verifyDownloadToken(token, secret);
    expect(verified).toEqual({ assessmentId: 'ast_1', r2Key: 'reports/ast_1.md' });
  });

  it('rejects tampered token', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.md', secret);
    const tampered = token.replace('ast_1', 'ast_2');
    const verified = await verifyDownloadToken(tampered, secret);
    expect(verified).toBeNull();
  });
});

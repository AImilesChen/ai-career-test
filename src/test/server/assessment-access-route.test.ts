import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/server/session', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/server/assessments', () => ({ getAssessment: vi.fn() }));

import { getSession } from '@/lib/server/session';
import { getAssessment } from '@/lib/server/assessments';
import { GET } from '@/app/api/v1/assessments/[id]/route';

const sessionMock = vi.mocked(getSession);
const assessmentMock = vi.mocked(getAssessment);

function request() {
  return new NextRequest('https://aicareertest.work/api/v1/assessments/ast_1');
}

function params() {
  return { params: Promise.resolve({ id: 'ast_1' }) };
}

describe('assessment access after session rotation', () => {
  beforeEach(() => vi.resetAllMocks());

  it('allows the same signed-in user after the original session is detached', async () => {
    sessionMock.mockResolvedValue({ id: 'session_new', userId: 'user_1' } as never);
    assessmentMock.mockResolvedValue({ id: 'ast_1', sessionId: null, userId: 'user_1' } as never);

    const response = await GET(request(), params());
    expect(response.status).toBe(200);
    expect(assessmentMock).toHaveBeenCalledWith('ast_1');
  });

  it('does not expose a detached assessment to a different user', async () => {
    sessionMock.mockResolvedValue({ id: 'session_other', userId: 'user_2' } as never);
    assessmentMock.mockResolvedValue({ id: 'ast_1', sessionId: null, userId: 'user_1' } as never);

    const response = await GET(request(), params());
    expect(response.status).toBe(404);
  });

  it('still allows an anonymous assessment in its originating session', async () => {
    sessionMock.mockResolvedValue({ id: 'session_anon', userId: null } as never);
    assessmentMock.mockResolvedValue({ id: 'ast_1', sessionId: 'session_anon', userId: null } as never);

    const response = await GET(request(), params());
    expect(response.status).toBe(200);
  });
});

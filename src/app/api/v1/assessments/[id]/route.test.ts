import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  assessmentBelongsToSession,
  assessmentBelongsToUser,
  getAssessment,
  getAssessmentForUser,
  getSession,
} = vi.hoisted(() => ({
  assessmentBelongsToSession: vi.fn(),
  assessmentBelongsToUser: vi.fn(),
  getAssessment: vi.fn(),
  getAssessmentForUser: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({ getSession }));
vi.mock('@/lib/server/assessments', () => ({
  assessmentBelongsToSession,
  assessmentBelongsToUser,
  getAssessment,
  getAssessmentForUser,
  ownedReportOrder:access.order,
}));

const access = vi.hoisted(()=>({list:vi.fn(),order:vi.fn(),job:vi.fn()}));
vi.mock('@/lib/server/result-history',()=>({resultHistory:access.list}));
vi.mock('@/lib/server/env',()=>({env:()=>({DB:{prepare:()=>({bind:()=>({first:access.job})})}})}));
import { GET } from './route';

const assessment = {
  id: 'assessment-1',
  sessionId: 'original-session',
  userId: 'user-1',
  answers: {},
  totals: {},
  strongest: 'realistic',
  matches: [],
  scoring: {},
  algorithmVersion: 'v1',
  dataVersion: 'v1',
  createdAt: '2026-08-01T00:00:00.000Z',
};

describe('GET assessment result', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.list.mockResolvedValue([{id:assessment.id,access:'free',processing:false}]);
    assessmentBelongsToSession.mockResolvedValue(false);
    assessmentBelongsToUser.mockResolvedValue(false);
  });

  it('returns only the scoped delivery state, never private answers or storage keys', async()=>{
    getSession.mockResolvedValue({id:'new-session',userId:'user-1'});
    assessmentBelongsToUser.mockResolvedValue(true);
    getAssessmentForUser.mockResolvedValue(assessment);
    access.list.mockResolvedValue([{id:assessment.id,access:'resume',processing:false}]);
    access.order.mockResolvedValue('paid');access.job.mockResolvedValue({status:'ready',r2Key:'sensitive'});
    const request=()=>GET(new NextRequest('https://aicareertest.work/v1/assessments/assessment-1'),{params:Promise.resolve({id:assessment.id})});
    const response=await request();const body=await response.json();
    expect(body.reportAccess).toEqual({access:'resume',processing:false,ready:true});
    expect(access.order).toHaveBeenCalledWith(assessment.id,{id:'new-session',userId:'user-1'});
    expect(response.headers.get('cache-control')).toContain('no-store');
    for(const key of ['answers','userId','sessionId'])expect(body).not.toHaveProperty(key);
    expect(JSON.stringify(body)).not.toContain('sensitive');
    access.order.mockResolvedValue(null);
    expect((await (await request()).json()).reportAccess).toBeNull();
    access.list.mockRejectedValue(new Error('outage'));
    expect((await (await request()).json()).reportAccess).toBeNull();
  });
  it('restores an account-owned assessment from a different signed-in session', async () => {
    getSession.mockResolvedValue({ id: 'new-session', userId: 'user-1' });
    assessmentBelongsToUser.mockResolvedValue(true);
    getAssessmentForUser.mockResolvedValue(assessment);

    const response = await GET(
      new NextRequest('https://aicareertest.work/v1/assessments/assessment-1'),
      { params: Promise.resolve({ id: 'assessment-1' }) },
    );

    expect(response.status).toBe(200);
    expect(assessmentBelongsToUser).toHaveBeenCalledWith('assessment-1', 'user-1');
    expect(getAssessmentForUser).toHaveBeenCalledWith('assessment-1', 'user-1');
    expect(getAssessment).not.toHaveBeenCalled();
  });

  it('keeps anonymous access scoped to the current session', async () => {
    getSession.mockResolvedValue({ id: 'anonymous-session', userId: null });
    assessmentBelongsToSession.mockResolvedValue(true);
    getAssessment.mockResolvedValue({ ...assessment, sessionId: 'anonymous-session', userId: null });

    const response = await GET(
      new NextRequest('https://aicareertest.work/v1/assessments/assessment-1'),
      { params: Promise.resolve({ id: 'assessment-1' }) },
    );

    expect(response.status).toBe(200);
    expect(assessmentBelongsToSession).toHaveBeenCalledWith('assessment-1', 'anonymous-session');
    expect(assessmentBelongsToUser).not.toHaveBeenCalled();
  });

  it('does not disclose an assessment owned by another account', async () => {
    getSession.mockResolvedValue({ id: 'new-session', userId: 'user-1' });

    const response = await GET(
      new NextRequest('https://aicareertest.work/v1/assessments/assessment-other'),
      { params: Promise.resolve({ id: 'assessment-other' }) },
    );

    expect(response.status).toBe(403);
    expect(getAssessmentForUser).not.toHaveBeenCalled();
    expect(getAssessment).not.toHaveBeenCalled();
  });
});

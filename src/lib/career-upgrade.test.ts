import { describe, it, expect } from 'vitest';
import { score, questions, DATA_VERSION } from './questions';
import occupations from './occupation-index.json';
import { bankVersion, draftVersion } from './server/assessments';
import { canonicalCareerId } from './server/provider-safety';
import { anonymousAssessmentData } from './server/reports';
import { coachContextFromAssessment, providerSafeCoachPayload } from './server/coach';
import { buildJobFeedRecommendation } from './server/job-feed';
import { readAssessment } from './server/assessment-request';
import { createApiClient } from './api';

const same = (v: number) => Object.fromEntries(questions.map(q => [q.id, v]));
const types = ['realistic', 'investigative', 'artistic', 'social', 'enterprising', 'conventional'];
const profile = (type: string) => Object.fromEntries(questions.map(q => [q.id, q.scales[0].key === type ? 5 : 2]));

describe('career-fit v2', () => {
  it('sends the same version when creating, saving and submitting a draft', async () => {
    const payloads: unknown[] = [];
    const client = createApiClient('https://example.invalid', async (_, request) => {
      payloads.push(JSON.parse(String(request?.body)));
      return Response.json({id: 'draft_v3_fixture'});
    });
    const draft = await client.createAssessmentDraft({1: 3});
    await client.updateAssessmentDraft(draft.id, {1: 4});
    await client.submitAssessment(same(4), {draftId: draft.id});
    expect(payloads).toEqual([
      {dataVersion: DATA_VERSION,answers:{1:3}}, {dataVersion: DATA_VERSION,answers:{1:4}},
      {dataVersion: DATA_VERSION,answers:same(4),draftId:draft.id},
    ]);
  });
  it('rejects unknown versions and both directions of draft mixing before persistence', () => {
    const answers = same(3);
    for (const dataVersion of [null, '', 'v91', 3]) {
      for (const op of ['create','submit','update'] as const) {
        expect(readAssessment({dataVersion, answers},op)).toMatchObject({error:{status:409}});
      }
    }
    for (const [dataVersion,draftId] of [[undefined,'draft_v3_123'], [DATA_VERSION,'draft_123']] as const) {
      expect(readAssessment({dataVersion, answers},'update',draftId)).toMatchObject({error:{status:409}});
      expect(readAssessment({dataVersion, answers,draftId},'submit')).toMatchObject({error:{status:409}});
    }
    expect(readAssessment({answers},'submit')).toMatchObject({version:'question-bank-v2.0.0'});
    expect(readAssessment({dataVersion:DATA_VERSION,answers:{41:3}},'create')).toMatchObject({error:{status:400}});
    expect(readAssessment({dataVersion:DATA_VERSION,answers:{1:1}},'submit')).toMatchObject({error:{status:400}});
  });
  it('passes all 878 titles through report, job and coach adapters without passing user text', () => {
    for (const {title} of occupations) {
      const id=canonicalCareerId(title);
      const result={careerMatches:[{title,matchScore:81,description:'private@example.invalid'}]};
      const data=anonymousAssessmentData({result_json:JSON.stringify(result),matches:JSON.stringify([title])});
      expect(data.scoring.careerMatches).toEqual([{careerId:id,matchScore:81}]);
      expect(data.legacySummary.careerIds).toEqual([id]);
      expect(coachContextFromAssessment(result).topCareer).toBe(title);
      expect(providerSafeCoachPayload('career_exploration',[],[id!, 'private@example.invalid']).top_career_ids).toEqual([id]);
      expect(buildJobFeedRecommendation(result,[title]).careerTitle).toBe(title);
    }
    expect(canonicalCareerId('Data Analyst')).toBe('data-analyst');
  });
  it('has complete, attributable profiles with unique IDs and safe provider slugs', () => {
    expect(occupations).toHaveLength(878);
    expect(new Set(occupations.map(row => row.code)).size).toBe(878);
    const ids = occupations.map(row => canonicalCareerId(row.title));
    expect(new Set(ids).size).toBe(878);
    expect(ids.every(id => id && /^[-a-z0-9]+$/.test(id))).toBe(true);
    expect(occupations.every(r => r.interests.length === 6 && r.style.length === 5 && r.skills.length === 5 &&
      [...r.interests, ...r.style, ...r.skills].every(v => Number.isInteger(v) && v >= 0 && v <= 100))).toBe(true);
    expect(canonicalCareerId('private@example.com')).toBeNull();
  });
  it('marks each prompt source and keeps keys separate', () => {
    expect(questions.filter(q => q.source.startsWith('IPIP'))).toHaveLength(22);
    expect(questions.every(q => q.scales.length === 1)).toBe(true);
    expect(new Set(questions.map(q => q.text)).size).toBe(40);
    expect(questions[13].scales[0].key).toBe('compensation');
    expect(questions[39].scales[0].family).toBe('aiReadiness');
  });
  it.each(types)('aligns the top option with a strong %s interest', type => {
    expect(questions.filter(q => q.scales[0].key === type)).toHaveLength(3);
    const result = score(profile(type));
    expect(result.responseQuality).toBe('differentiated');
    const roles = result.careerMatches;
    const row = occupations.find(r => r.code === roles[0].occupationCode)!;
    expect(row.interests[types.indexOf(type)]).toBe(Math.max(...row.interests));
    expect(new Set(result.matches).size).toBe(5);
    for (const role of roles) {
      expect(roles.filter(r => r.occupationCode?.slice(0,5) === role.occupationCode?.slice(0,5)).length).toBeLessThanOrEqual(2);
      expect(role.matchScore).toBeGreaterThan(0);
      expect(role.activity).toBeTruthy();
      expect(role.description).toBeTruthy();
    }
  });
  it.each([1,2,3,4,5])('does not claim a top match from all %i responses', value => {
    const result = score(same(value));
    expect(result.responseQuality).toBe('limited');
    expect(result.careerMatches.every(r => r.matchScore === undefined && r.interestFit === undefined)).toBe(true);
    expect(coachContextFromAssessment(result).topCareer).toBeNull();
    expect(buildJobFeedRecommendation(result,result.matches).careerTitle).toBeNull();
    expect(anonymousAssessmentData({result_json:result}).scoring.responseQuality).toBe('limited');
  });
  it('isolates pay and AI priorities from unsupported occupation claims', () => {
    const answers = profile('artistic');
    const a = score(answers), b = score({...answers, 14:5, 38:5});
    expect(a.matches).toEqual(b.matches);
    expect(b.valueChecks?.join()).toContain('pay ranges');
    expect(a.valueChecks).not.toEqual(b.valueChecks);
    expect(a.aiSuggestion).not.toEqual(b.aiSuggestion);
    expect(b.careerMatches[0].valuesFit).toBeUndefined();
  });
  it('keeps unversioned clients and new draft IDs on separate banks', () => {
    expect(bankVersion(undefined)).toBe('question-bank-v2.0.0');
    expect(bankVersion('v99')).toBeNull();
    expect(draftVersion('draft_v3_123')).toBe(DATA_VERSION);
    expect(draftVersion('draft_old')).toBe(bankVersion(undefined));
  });
});

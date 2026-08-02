import { describe, expect, it } from 'vitest';
import { coachContextFromAssessment } from './coach';

describe('coachContextFromAssessment', () => {
  it('returns only the assessment career context needed by the guided start screen', () => {
    expect(coachContextFromAssessment(JSON.stringify({
      strongest: 'interests',
      careerMatches: [
        { title: 'Data Analyst', matchScore: 91, skillGaps: ['SQL'] },
        { title: 'Product Analyst', matchScore: 86 },
        { title: 'Business Intelligence Analyst', matchScore: 82 },
      ],
      answers: { private: 'must not leave the server response' },
    }))).toEqual({
      topCareer: 'Data Analyst',
      otherMatches: ['Product Analyst', 'Business Intelligence Analyst'],
      strongestSignal: 'interests',
    });
  });

  it('fails closed to an empty context for malformed assessment results', () => {
    expect(coachContextFromAssessment('{not-json')).toEqual({
      topCareer: null,
      otherMatches: [],
      strongestSignal: null,
    });
  });
});

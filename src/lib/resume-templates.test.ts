import { describe, expect, it } from 'vitest';
import { RESUME_TEMPLATE_IDS, RESUME_TEMPLATE_THEMES, resumeTemplateVisualSignature } from './resume-templates';

describe('resume template visual identities', () => {
  it('gives every template a stable, distinguishable visual signature', () => {
    const signatures = RESUME_TEMPLATE_IDS.map((template) => resumeTemplateVisualSignature(template));
    expect(new Set(signatures)).toHaveLength(RESUME_TEMPLATE_IDS.length);
  });

  it('encodes the five named template promises without changing reading order', () => {
    expect(RESUME_TEMPLATE_THEMES.minimal).toMatchObject({
      fontFamily: 'sans', headerAlign: 'left', sectionRule: 'hairline', nameSize: 25,
    });
    expect(RESUME_TEMPLATE_THEMES.minimal.margin).toBeGreaterThan(RESUME_TEMPLATE_THEMES.modern.margin);
    expect(RESUME_TEMPLATE_THEMES.modern).toMatchObject({
      fontFamily: 'sans', sectionRule: 'strong', headerAlign: 'left',
    });
    expect(RESUME_TEMPLATE_THEMES.classic).toMatchObject({
      fontFamily: 'serif', headerAlign: 'center', sectionRule: 'double', experienceTreatment: 'timeline',
    });
    expect(RESUME_TEMPLATE_THEMES.executive).toMatchObject({
      fontFamily: 'serif', headerBand: 'navy', summaryTreatment: 'leadership', resultTreatment: 'accent',
    });
    expect(RESUME_TEMPLATE_THEMES.tech).toMatchObject({
      fontFamily: 'mono', density: 'compact', skillsTreatment: 'grouped', projectTreatment: 'stack',
    });
    expect(RESUME_TEMPLATE_IDS.every((template) => RESUME_TEMPLATE_THEMES[template].readingOrder === 'single-column')).toBe(true);
  });
});

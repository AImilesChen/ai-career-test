// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { empty, basic } from './builder-model';
import { fitResume, finishOptions } from './builder-finish';
import { cleanInput } from './builder-generation';
import { parseGeneration } from './server/builder-generation';

describe('Resume presentation', () => {
  const d = { ...empty(), role: 'Software Engineer', skills: 'Python, SQL', projects: 'Inventory tracker' };
  const page = [{ x: 50, y: 110, fill: '#000', text: 'resume' }];
  it('chooses designs for the target and career stage without inventing skills', () => {
    const original = structuredClone(d);
    const first = finishOptions(d, 'professional', ['React', 'SQL'], true)[0];
    expect(first.theme).toBe('tech');
    expect(first.skills).toContain('Python');
    expect(first.skills).toContain('SQL');
    expect(first.skills).not.toContain('React');
    expect(finishOptions(d, 'student', [], true)[0]).toMatchObject({ theme: 'graduate', emphasis: 'projects' });
    expect(finishOptions(d, 'transition', [], true)[0].theme).toBe('career-switcher');
    expect(finishOptions({ ...d, role: 'Product Designer' }, 'professional', [], true)[0].layout).toBe(
      'portfolio',
    );
    expect(d).toEqual(original);
  });
  it('respects a selected premium template and keeps free fallback templates available', () => {
    const selected = { ...d, ...empty('executive'), role: d.role, layout: 'standard' as const };
    expect(finishOptions(selected, 'professional', [], true)[0].theme).toBe('executive');
    expect(finishOptions(selected, 'professional', [], false).every((x) => basic.includes(x.theme))).toBe(true);
  });
  it('uses measured pages and preserves the draft on rendering failure', async () => {
    const fitted = await fitResume(d, 'professional', [], true, async (x) =>
      x.theme === 'tech' ? [page, page] : [page],
    );
    expect(fitted.layout).toBe('application');
    expect(fitted.projects).toBe(d.projects);
    expect(
      await fitResume(d, 'professional', [], true, async () => {
        throw Error('offline');
      }),
    ).toBe(d);
    expect(await fitResume(d, 'professional', [], true, async () => [[]])).toBe(d);
  });
});
describe('Paid full resume revisions', () => {
  const input = cleanInput({
    whole: true,
    mode: 'Advanced',
    target: 'Analyst',
    focus: ['SQL'],
    blocks: [{ id: 'job0', lines: ['Built reports using SQL.', 'Reduced reporting time by 20%.'] }],
  });
  function response(first: string, second: string) {
    return JSON.stringify({
      sections: [
        {
          id: 'job0',
          reason: 'impact',
          lines: [
            { text: first, refs: ['job0:1'] },
            { text: second, refs: ['job0:0'] },
          ],
        },
      ],
    });
  }
  it('requires a substantive change even if bullets were reordered', () => {
    expect(input.whole).toBe(true);
    expect(parseGeneration(input, response('Reduced reporting time by 20%.', 'Built reports using SQL.'))).toEqual(
      [],
    );
    expect(parseGeneration(input, response('Reduced reporting time by 20%!', 'BUILT reports using SQL'))).toEqual(
      [],
    );
    // A pair of synonym swaps no longer qualifies for a paid full rewrite.
    expect(parseGeneration(input, response('Cut reporting time by 20%.', 'Developed reports using SQL.'))).toEqual(
      [],
    );
    const source = {
      ...input,
      blocks: [{ id: 'job0', lines: ['Used SQL to build reports.', 'Reduced reporting time by 20%.'] }],
    };
    expect(
      parseGeneration(source, response('Reduced reporting time by 20%.', 'Built reports using SQL.')),
    ).toHaveLength(1);
  });
  it('rejects inflated achievements, unit substitutions and goals restated as results', () => {
    expect(parseGeneration(input, response('Cut reporting time by 50%.', 'Developed reports using SQL.'))).toEqual(
      [],
    );
    for (const [source, output] of [
      ['Reduced reporting time by 4 hours.', 'Cut reporting time by 4 days.'],
      ['Aiming to reduce reporting time by 20%.', 'Cut reporting time by 20%.'],
    ]) {
      const revised = { ...input, blocks: [{ id: 'job0', lines: ['Built reports using SQL.', source] }] };
      expect(parseGeneration(revised, response(output, 'Developed reports using SQL.'))).toEqual([]);
    }
  });
});

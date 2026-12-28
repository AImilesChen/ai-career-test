// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { editorialBrief, editorialLine } from './builder-editorial';
import { empty, position } from './builder-model';
import { cleanInput } from './builder-generation';
import { generationRequest, parseGeneration } from './server/builder-generation';
import { supportedFocus } from './builder-strategy';
import { fitResume } from './builder-finish';
import { renderResume } from './builder-pdf';

const input = cleanInput({
  whole: true,
  mode: 'Advanced',
  stage: 'professional',
  target: 'Operations coordinator',
  focus: ['invoices', 'Excel'],
  blocks: [
    {
      id: 'job0',
      lines: [
        'Trained 15 staff on opening procedures.',
        'Used Excel to reconcile vendor invoices.',
        'Our team reduced errors by 25%.',
      ],
    },
  ],
});
const draft = {
  ...empty(),
  role: input.target,
  skills: 'SQL, Excel, PostgreSQL',
  jobs: [{ ...position(), lines: input.blocks[0].lines.join('\n') }],
};
describe('Evidence for a complete rewrite', () => {
  it('scopes the role to relevant, supported evidence only', () => {
    const focus = supportedFocus(
      draft,
      'Send invoices to recruiting@example.org. Excel and PostgreSQL required.',
      ['SQL', 'Excel'],
    );
    expect(focus.join(' ')).toMatch(/invoice/);
    expect(focus.join(' ').toLowerCase()).toContain('excel');
    expect(focus.join(' ')).not.toMatch(/recruiting|example|PostgreSQL|SQL|@/i);
    expect(editorialBrief(input).focusRefs[0]).toBe('job0:1');
    expect(editorialBrief({ ...input, focus: ['staff'] }).focusRefs[0]).toBe('job0:0');
    const body = JSON.parse(generationRequest(input, 'test').messages[1].content);
    expect(body.guidance).not.toHaveProperty('edits');
    expect(body.guidance).not.toHaveProperty('profile');
    expect(body.guidance.priority[0]).toEqual('job0:1');
    expect(body.blocks).toEqual(input.blocks);
    expect(generationRequest({ ...input, whole: undefined }, 'test').messages[1].content).not.toContain(
      'guidance',
    );
  });
  it('accepts the cited transformation only against its own line', () => {
    const lines = editorialBrief(input).groups[0].ranked.map((r) => ({ text: r.text, refs: [r.ref] }));
    const content = JSON.stringify({ sections: [{ id: 'job0', reason: 'clarity', lines }] });
    expect(parseGeneration(input, content)).toHaveLength(1);
    expect(parseGeneration(input, content.replace('Excel', 'Tableau'))).toEqual([]);
    expect(parseGeneration(input, content.replace('Our team reduced', 'Reduced'))).toEqual([]);
    expect(parseGeneration(input, content.replace('25%', '50%'))).toEqual([]);
    expect(parseGeneration(input, content.replace('job0:1', 'job0:0'))).toEqual([]);
  });
  it('keeps duties, goals and shared outcomes distinct', () => {
    for (const l of [
      'Assisted with research.',
      'Our team saved 4 hours.',
      'Planned to develop dashboards.',
      'Used SQL to reduce response time.',
      'Projected savings of 4 hours.',
    ])
      expect(editorialLine(l)).toBe(l);
    const dependent = ['Investigated payment failures.', 'This reduced errors by 25%.'];
    expect(
      editorialBrief({ ...input, blocks: [{ id: 'job0', lines: dependent }] }).groups[0].ranked.map((r) => r.text),
    ).toEqual(dependent);
  });
  it('does not turn project work into employment for students or career changers', () => {
    for (const stage of ['student', 'transition'] as const) {
      const x = {
        ...input,
        stage,
        blocks: [...input.blocks, { id: 'project0', lines: ['Used Excel to review invoices.'] }],
      };
      const profile = editorialBrief(x).profile;
      expect(profile[0]?.text).toContain('Project experience');
      if (stage === 'transition') expect(profile[1]?.text).toContain('Prior experience');
      const content = JSON.stringify({
        sections: [
          {
            id: 'project0',
            reason: 'project',
            lines: [{ refs: ['project0:0'], text: 'Reviewed invoices using Excel.' }],
          },
          {
            id: 'summary',
            reason: 'profile',
            lines: [{ refs: ['project0:0'], text: 'Used Excel to review invoices.' }],
          },
        ],
      });
      expect(parseGeneration({ ...x, blocks: [x.blocks[1]] }, content)).toEqual([]);
    }
  });
});
describe('Page quality', () => {
  it('measures other layouts when a first-page fit is too sparse', async () => {
    const fitted = await fitResume({ ...draft, role: 'Developer' }, 'expert', [], true, async (d) => [
      [{ text: 'work', x: 40, y: d.layout === 'application' ? 90 : 460, fill: '#111' }],
    ]);
    expect(fitted.layout).toBe('application');
  });
  it('keeps long roles, continuation rows and multiple project headers in the exported pages', async () => {
    const d = {
      ...draft,
      theme: 'executive' as const,
      name: 'Taylor West',
      projects: 'First build\n• Designed a schedule.\nSecond build\n• Tested the revised schedule.',
      jobs: Array.from({ length: 9 }, (_, i) => ({
        ...position(),
        title: 'Customer Operations Manager',
        company: 'Company ' + i,
        dates: '2019 - Present',
        lines:
          '• Reconciled weekly invoices using an audit log and reviewed delayed payments with the finance group.\n'.repeat(
            5,
          ),
      })),
    };
    const { pages } = await renderResume(d, async () => {
      throw Error('Unexpected font');
    });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      const lines = page.filter((r) => r.text);
      expect(lines.length).toBeGreaterThan(1);
      for (const r of lines) {
        expect(r.x + (r.length || 0)).toBeLessThanOrEqual(600);
        expect(r.y).toBeGreaterThanOrEqual(38);
      }
    }
    expect(pages.flat().filter((r) => r.text?.includes('Company '))).toHaveLength(9);
    expect(pages.flat().find((r) => r.text === 'Second build')?.bold).toBe(true);
  });
});

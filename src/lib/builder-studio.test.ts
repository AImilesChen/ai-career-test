// @vitest-environment node
import { it, expect } from 'vitest';
import { readDraft, plain } from './builder-model';
import { matchJobEvidence } from './server/ats-evidence';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
import { generate, localCopies, revise, valueOf } from './builder-studio';
import { seed } from '@/components/builder/example';

it('allows declining a headline without changing past roles or the source', () => {
  const source = plain(seed);
  const g = generate(seed, 'Design Manager', 'Required: Kotlin and Go', 'transition');
  expect(g.changes.map((c) => c.id)).toContain('role');
  expect(g.d.jobs.map((j) => j.title)).toEqual(seed.jobs.map((j) => j.title));
  expect(plain(g.d)).not.toMatch(/Kotlin/);
  let d = g.d;
  for (const c of g.changes) {
    expect(valueOf(d, c.id)).toEqual(c.after);
    d = revise(d, c.id, c.before);
  }
  expect(plain(seed)).toBe(source);
  expect(plain(d)).toBe(source);
});
it('moves new evidence into the correct role, keeps numerical scope and preserves style', () => {
  const g = generate({ ...seed, tone: 'ink', inset: 56 }, seed.role, '', 'expert', {
    'work-0-1': 'I prepared an interview guide with the research team.',
  });
  expect(g.d.jobs[0].lines).toContain('interview guide');
  expect(g.d.jobs[1].lines).not.toContain('interview guide');
  expect(g.d.jobs[0].lines).toMatch(/68% to 84%/);
  expect(g.d.inset).toEqual(56);
  expect(g.d.tone).toEqual('ink');
});
it('reads previous copies and only accepts supported settings', () => {
  const d = readDraft({ ...seed, unknown: 'test' });
  expect(d).toEqual(seed);
  for (const invalid of [{ inset: 0 }, { scale: '1' }, { tone: '__proto__' }, { typeface: 'Georgia' }]) {
    expect(() => readDraft({ ...seed, ...invalid })).toThrow();
  }
  expect(localCopies(JSON.stringify([{ id: 'a', job: '', draft: d }]))[0].draft).toEqual(seed);
  expect(() => localCopies('not JSON')).toThrow();
  expect(() => localCopies(JSON.stringify([{ job: [], draft: d }]))).toThrow();
});
it.each(['portfolio', 'application'] as const)(
  'uses the selected design in both the preview and the downloaded %s',
  async (layout) => {
    const draft = readDraft({ ...seed, layout, inset: 34, scale: 0.5, tone: 'navy', typeface: 'Sans' });
    const { pages, pdf } = await renderResume(draft, async () => {
      throw Error('unexpected font');
    });
    const name = pages[0].find((row) => row.text === seed.name);
    expect(name?.bold).toBe(true);
    expect(name?.serif).toBeFalsy();
    expect(name?.x).toBe(layout === 'portfolio' ? 36 : 34);
    expect(pages[0].some((row) => row.fill === '#1b3655')).toBe(true);
    const { text } = await extractResumePdf(pdf, 30000);
    expect(text).toContain('Nora Bennett');
    expect(text).toContain('Harbor Studio');
    expect(text).toContain('68%');
    expect(text).toContain('84%');
  },
);

it('leads with demonstrated required work over an unrelated metric without adding missing skills', () => {
  const example = 'Created Excel forecasts for weekly inventory planning.';
  const base = {
    ...seed,
    skills: 'SQL, Excel',
    summary: '',
    projects: '',
    jobs: [
      {
        title: 'Analyst',
        company: 'Hill Market',
        dates: '2020 – Present',
        lines: '• Reduced reporting time by 22% using SQL.\n• ' + example,
      },
    ],
  };
  const jd = 'Demand Planner\nRequired qualifications\n- Experience with Excel.\n- Experience with Kubernetes.';
  const signals = {
    priority: ['Excel', 'Kubernetes'],
    required: 2,
    supported: 1,
    listed: [],
    applied: ['Excel'],
    criteria: [
      { term: 'Excel', kind: 'skill', importance: 'required', supported: true, reason: '', lines: ['• ' + example] },
      { term: 'Kubernetes', kind: 'skill', importance: 'required', supported: false, reason: '', lines: [] },
    ],
  };
  const result = generate(base, 'Demand Planner', jd, 'expert', {}, signals);
  expect(result.d.jobs[0].lines.split('\n')[0]).toContain('Excel');
  expect(result.d.jobs[0].lines).toContain('22%');
  expect(plain(result.d)).not.toContain('Kubernetes');
  expect(plain(result.d)).not.toMatch(/forecast(?:ed|ing) weekly inventory planning/i);
  expect(matchJobEvidence(plain(result.d), jd).evidence[0].state).toBe('supported');
  expect(
    generate(base, 'Demand Planner', jd, 'expert', {}, signals, undefined, 'Conservative').d.jobs[0].lines,
  ).toEqual(base.jobs[0].lines);
});

it('distinguishes planning work from an intention to learn or use a skill', () => {
  const job = 'Required: Excel';
  const state = (line: string) => matchJobEvidence('Experience\n' + line, job).evidence[0].state;
  expect(state('Created Excel forecasts for weekly inventory planning.')).toBe('supported');
  expect(state('Planning to use Excel for inventory planning.')).not.toBe('supported');
  expect(state('Learning Excel for demand planning.')).not.toBe('supported');
});

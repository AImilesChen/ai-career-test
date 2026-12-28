// @vitest-environment node
import { it, expect, describe, vi } from 'vitest';
import { cleanInput, outline, type GenerationInput, writingBlocks } from './builder-generation';
import { analyzePosting, organizeSections, writingEvidence } from './builder-evidence';
import { editorialBrief, editorialLine } from './builder-editorial';
import { finishOptions } from './builder-finish';
import { noSignals } from './builder-guide';
import { interview } from './builder-interview';
import { empty, position, plain, readDraft } from './builder-model';
import { renderResume } from './builder-pdf';
import { strategy, type Stage } from './builder-strategy';
import { generationRequest, generateSections, parseGeneration } from './server/builder-generation';

const work = [
  'Built retail dashboards using Excel.',
  'Cleaned and standardized over 50,000 customer and sales records using Excel.',
  'Improved data accuracy from 85% to 98%.',
  'Developed automated reporting templates. Reduced weekly reporting time by 40%.',
];
const jd =
  'Key responsibilities:\nAutomate reports.\nRequired skills:\nData cleaning and Excel. SQL required.\nPreferred:\nBuild dashboards in Power BI.\nSend applications to private@example.org.';
const draft = {
  ...empty(),
  role: 'Data Analyst',
  name: 'Private Name',
  contact: 'hidden@example.org',
  skills: 'Excel',
  education: 'Private College',
  certifications: 'Private qualification',
  other: 'Languages: French',
  jobs: [{ ...position(), title: 'Analyst', company: 'Private Company', lines: work.join('\n') }],
};
const data = outline(draft, 'Advanced', draft.role, noSignals, 'professional');
const signals = {
  ...noSignals,
  criteria: [
    { term: 'Excel', supported: true, kind: 'skill', importance: 'required', reason: '', lines: [work[1]] },
    { term: 'SQL', supported: false, kind: 'skill', importance: 'required', reason: '', lines: [] },
    { term: 'Power BI', supported: false, kind: 'skill', importance: 'preferred', reason: '', lines: [] },
    { term: '2 years', supported: false, kind: 'experience', importance: 'required', reason: '', lines: [] },
  ],
};
const analysis = writingEvidence(data.input.blocks, jd, signals);
const full = cleanInput({ ...data.input, whole: true, anchors: analysis.anchors });

describe('Role evidence', () => {
  it('ranks duties against actual lines, keeps gaps and the job locally, and protects unselected fields', () => {
    expect(analysis.skills).toEqual(['Excel']);
    expect(analysis.gaps.map((g) => g.term)).toEqual(['SQL', 'Power BI', '2 years']);
    expect(analysis.anchors.find((a) => a.ref === 'job0:1')).toMatchObject({
      priority: 'required',
      topics: ['quality'],
    });
    expect(analyzePosting(jd).needs.get('automation')).toBe('responsibility');
    const payload = generationRequest(full, 'offline').messages[1].content;
    expect(payload).not.toMatch(/private|hidden|SQL|Power BI|2 years|French|@/i);
    const guide = JSON.parse(payload).guidance;
    expect(guide.track).toBe('technical');
    expect(guide.strengths).toContainEqual({ ref: 'job0:1', name: 'data cleaning' });
    expect(guide).not.toHaveProperty('profile');
    expect(guide).not.toHaveProperty('edits');
    // Lead with the verified accuracy improvement and its scale, ahead of the optional dashboard.
    expect(guide.priority.slice(0, 2)).toEqual(['job0:2', 'job0:1']);
  });
  it('uses priorities even when the required action and the vacancy are worded differently', () => {
    const blocks = [
      {
        id: 'job0',
        lines: ['Managed 100 campaigns.', 'Removed duplicate records.', 'Planned to validate data using SQL.'],
      },
    ];
    const a = writingEvidence(blocks, 'Preferred: campaigns.\nRequired: Data quality.', noSignals);
    expect(a.anchors.map((x) => x.ref)).toEqual(['job0:1', 'job0:0']);
    expect(editorialBrief({ ...full, blocks, anchors: a.anchors }).focusRefs[0]).toBe('job0:1');
    const other = writingEvidence(blocks, 'Required: campaigns.\nPreferred: data quality.', noSignals);
    expect(editorialBrief({ ...full, blocks, anchors: other.anchors }).focusRefs[0]).toBe('job0:0');
  });
  it('never accepts made-up or out-of-scope anchors', () => {
    for (const a of [
      { ref: 'job4:1', priority: 'required', topics: [] },
      { ref: 'job0:1', priority: 'required', topics: ['care'] },
      { ref: 'job0:1', priority: 'ignore rules', topics: [] },
    ]) {
      expect(() => cleanInput({ ...full, anchors: [a] })).toThrow();
    }
    expect(
      cleanInput({ ...full, anchors: [{ ...analysis.anchors[0], raw: jd }] }).anchors?.[0],
    ).not.toHaveProperty('raw');
  });
  it('targets interview prompts at the relevant activity without converting the posting into a user fact', () => {
    const d = { ...draft, jobs: [{ ...draft.jobs[0], lines: '• Managed campaigns.\n• Cleaned datasets.' }] };
    const qs = interview(
      d,
      noSignals,
      strategy(d, d.role, 'Required: Data quality.', noSignals, [], 'professional'),
    );
    expect(qs[0].entry.text).toContain('Cleaned');
    expect(qs.some((q) => q.ask.includes('data errors'))).toBe(true);
  });
});

const cases: [Stage, string, string, string, string, string][] = [
  ['student', 'UX designer', 'project0', 'Used Figma to design a checkout prototype.', 'student', 'education'],
  ['graduate', 'Sales representative', 'job0', 'Used Salesforce to track sales leads.', 'graduate', 'experience'],
  [
    'transition',
    'Operations coordinator',
    'project0',
    'Used Excel to schedule retail shifts.',
    'transition',
    'projects',
  ],
  [
    'professional',
    'Marketing associate',
    'job0',
    'Used Mailchimp to segment marketing audiences.',
    'professional',
    'experience',
  ],
  ['professional', 'Backend developer', 'job0', 'Used Python to test payment APIs.', 'technical', 'skills'],
  ['lead', 'Support manager', 'job0', 'Used Zendesk to monitor support tickets.', 'lead', 'experience'],
  ['expert', 'Database specialist', 'job0', 'Used PostgreSQL to validate inventory records.', 'expert', 'skills'],
  [
    'professional',
    'Sales representative',
    'job0',
    'Used Salesforce to track renewals.',
    'professional',
    'experience',
  ],
];
describe('Professional writing strategies', () => {
  it('links outcomes in one role, never transfers an outcome to a different role', () => {
    const lines = [
      'Removed duplicate entries and corrected inconsistent data. Improved data accuracy from 85% to 98%.',
      'Developed automated reporting templates. Reduced weekly reporting time by 40%.',
    ];
    const brief = editorialBrief({ ...full, anchors: [], blocks: [{ id: 'job0', lines: [work[1], ...lines] }] });
    const pair = brief.profile.find((r) => r.text.includes('85%') && r.text.includes('40%'));
    expect(pair?.refs.sort()).toEqual(['job0:1', 'job0:2']);
    expect(brief.groups[0].ranked.find((r) => r.ref === 'job0:1')?.proofTypes).toEqual(['outcome', 'problem']);
    expect(editorialLine(lines[0])).toBe(
      'Removed duplicate entries, corrected inconsistent data, and improved data accuracy from 85% to 98%.',
    );
    expect(editorialLine(lines[1])).toBe(
      'Developed automated reporting templates and reduced weekly reporting time by 40%.',
    );
    const split = editorialBrief({
      ...full,
      anchors: [],
      blocks: [
        { id: 'job0', lines: [work[1], lines[0]] },
        { id: 'job1', lines: [lines[1]] },
      ],
    });
    expect(split.profile.some((r) => r.text.includes('85%') && r.text.includes('40%'))).toBe(false);
    const shared = 'Developed a template. Our team reduced reporting time by 40%.';
    expect(editorialLine(shared)).toBe(shared);
  });
  it('does not use a negated skill, an unverified duty or a benefits paragraph to prioritize evidence', () => {
    expect(
      analyzePosting('Required: Excel.\nBenefits:\nSales incentives and leadership training.').needs.size,
    ).toBe(0);
    expect(
      writingEvidence([{ id: 'job0', lines: ['Never used SQL to validate data.'] }], jd, signals).anchors,
    ).toEqual([]);
  });
  it.each(cases)(
    '%s / %s: generates a cited revision and renders the intended section first',
    async (stage, role, id, line, track, emphasis) => {
      const d = {
        ...draft,
        role,
        jobs: [{ ...position(), lines: id === 'job0' ? line : '' }],
        projects: id === 'project0' ? 'Class project\n• ' + line : '',
      };
      const task = outline(d, 'Advanced', role, noSignals, stage);
      const info = writingEvidence(task.input.blocks, 'Responsibilities: ' + line, noSignals);
      const input = cleanInput({ ...task.input, whole: true, anchors: info.anchors });
      expect(editorialBrief(input).track).toBe(track);
      // Emulate a provider independently of the prompt. No candidate sentences are sent.
      const transport = vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        const guidance = JSON.parse(body.messages[1].content).guidance;
        expect(guidance.edits).toBeUndefined();
        const edit = { text: editorialLine(line), ref: id + ':0' };
        const content = JSON.stringify({
          sections: [{ id, reason: 'clarity', lines: [{ text: edit.text, refs: [edit.ref] }] }],
        });
        return Response.json({ choices: [{ message: { content } }] });
      });
      const edits = await generateSections(input, { DEEPSEEK_API_KEY: 'offline-fixture' }, transport);
      expect(transport).toHaveBeenCalledOnce();
      expect(edits).toHaveLength(1);
      expect(edits[0].lines[0]).not.toBe(line);
      expect(edits[0].refs).toEqual([id + ':0']);
      const merged = task.merge(d, edits).version;
      const next = organizeSections(merged, stage, info.anchors, writingBlocks(d).blocks);
      const ready = readDraft(finishOptions(next, stage, [], true)[0]);
      expect(ready.emphasis).toBe(emphasis);
      expect(ready.education).toBe(d.education);
      expect(ready.other).toBe(d.other);
      expect(ready.certifications).toBe(d.certifications);
      const output = await renderResume(ready, async () => {
        throw Error('font');
      });
      expect(output.pdf.length).toBeGreaterThan(900);
      expect(plain(ready)).toContain(edits[0].lines[0]);
      expect(plain(d)).toContain(line);
    },
  );
  it('uses only evidenced methods and keeps qualification fields and custom categories intact', () => {
    const ready = organizeSections(draft, 'professional', analysis.anchors, full.blocks);
    expect(ready.skills).toContain('Data cleaning');
    expect(ready.skills).toContain('Report automation');
    expect(ready.skills).not.toMatch(/Power BI|SQL/);
    const userSkills = 'Languages: English, French';
    expect(
      organizeSections({ ...draft, skills: userSkills }, 'professional', analysis.anchors, full.blocks).skills,
    ).toBe(userSkills);
    expect(
      organizeSections(
        draft,
        'lead',
        [],
        [{ id: 'job0', lines: ['Planned to clean datasets.', 'Our team managed campaigns.'] }],
      ).skills,
    ).toBe('Excel');
  });
  it('protects scarce, team and hypothetical evidence', () => {
    for (const sentence of [
      'Our team reduced time by 40%.',
      'Proposed a dashboard.',
      'Helped clean data.',
      'Planned to manage accounts.',
    ]) {
      const input: GenerationInput = { ...full, anchors: [], blocks: [{ id: 'job0', lines: [sentence] }] };
      expect(editorialBrief(input).strengthsBySource).toEqual([]);
      expect(editorialLine(sentence)).toBe(sentence);
    }
  });
  it('rejects a lost baseline, swapped metrics, false ownership, new tools and a missing qualification', () => {
    const source = [
      'Improved data accuracy from 85% to 98%.',
      'Reduced reporting time by 40%.',
      'Our team monitored 5 accounts.',
      'Used Excel to validate sales records.',
    ];
    const input: GenerationInput = {
      ...full,
      anchors: [],
      blocks: [
        { id: 'job0', lines: source },
        { id: 'summary', lines: ['PMP certified.'] },
      ],
    };
    const rows = source.map((text, i) => ({ text: editorialLine(text), refs: ['job0:' + i] }));
    const content = JSON.stringify({ sections: [{ id: 'job0', reason: 'impact', lines: rows }] });
    expect(parseGeneration(input, content)).toHaveLength(1);
    for (const bad of [
      content.replace('from 85% ', ''),
      content.replace('Our team monitored', 'Monitored'),
      content.replace('Excel', 'SQL'),
      content.replace('data accuracy', 'reporting time'),
    ])
      expect(parseGeneration(input, bad)).toEqual([]);
    expect(
      parseGeneration(
        input,
        JSON.stringify({
          sections: [...JSON.parse(content).sections, { id: 'summary', reason: 'profile', lines: [rows[3]] }],
        }),
      ),
    ).toEqual([]);
  });
});

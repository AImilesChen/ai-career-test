// @vitest-environment node
import { it, expect } from 'vitest';
import { empty, plain, position } from './builder-model';
import { interview, issue, useful, placeholder, answered, searchRoles, workGuide, ideas } from './builder-interview';
import { strategy } from './builder-strategy';
import { generate } from './builder-studio';
import { noSignals } from './builder-guide';
import catalog from './occupation-index.json';
import { preservesFacts } from './builder-writing';

const base = {
  ...empty(),
  name: 'Jo',
  contact: 'jo@example.org',
  skills: 'Excel, Zendesk, Coaching, Training',
  jobs: [
    {
      title: 'Support Manager',
      company: 'North',
      dates: '2023 – Present',
      lines: '• I managed customer support and trained new employees.',
    },
  ],
};
const plan = strategy(base, 'Operations Manager', '', noSignals, catalog);
const flow = interview(base, noSignals, plan);
it.each(['ss', '• ss', 'sdfg', 'sdff', 'asdf', 'ssdc', 'assd', 'asss', 'ss. Sdfg. Sdff.', '----'])(
  'blocks unfinished input %s',
  (v) => expect(useful(v)).toBe(false),
);
it('allows short names, multilingual examples, abbreviations and optional contact', () => {
  for (const v of ['SQL', 'HR', 'UX', 'Li', '李', 'SSD']) expect(placeholder(v)).toBe(false);
  expect(issue({ ...base, contact: '', name: '李', skills: 'SQL, HR, UX' }, true)).toBe('');
  expect(useful('维护订单系统')).toBe(true);
  expect(issue({ ...base, contact: '+44 (0) 7700-900000' }, true)).toBe('');
  expect(issue({ ...base, contact: 'asdf' }, true)).toMatch(/email/i);
  expect(issue({ ...base, jobs: [{ ...base.jobs[0], lines: '• ss' }] }, false)).toBeTruthy();
  expect(issue({ ...base, jobs: [position()], projects: 'A class project' }, true)).toMatch(/Below/);
});
it('restricts searches to relevant choices and never inserts ideas', () => {
  expect(catalog).toHaveLength(878);
  expect(searchRoles(catalog, '')).toHaveLength(0);
  expect(searchRoles(catalog, 'UX Designer')[0].code).toBe('15-1255.00');
  expect(searchRoles(catalog, 'database admin')[0].title).toBe('Database Administrators');
  expect(searchRoles(catalog, 'my custom role')).toHaveLength(0);
  const help = workGuide('Database Administrator');
  expect(help.topics.map((t) => ideas[t]).every(Boolean)).toBe(true);
  expect(help.topics).toContain('Access controls');
});
it('asks for role, method and impact only while missing', () => {
  expect(flow.map((p) => p.kind)).toEqual(['detail', 'method', 'outcome']);
  expect(answered(flow[1], { 'work-0-0': 'I trained agents using a shared guide.' })).toBe(true);
  expect(answered(flow[2], { 'work-0-0-method': 'This reduced repeat calls.' })).toBe(true);
  expect(
    answered(flow[2], {
      'work-0-0-method': 'This reduced repeat calls.',
      'work-0-0-outcome': 'A note already entered.',
    }),
  ).toBe(false);
  const db = { ...base, jobs: [{ ...base.jobs[0], lines: '• I managed databases.' }] };
  expect(
    interview(db, noSignals, plan)
      .map((q) => q.ask)
      .join(' '),
  ).toMatch(/queries/);
});
it('writes a supported summary and retains evidence across three answers', () => {
  const notes = {
    'work-0-0': 'I supervised 14 agents.',
    'work-0-0-method': 'I trained 12 new hires and created a training handbook.',
    'work-0-0-outcome': 'Onboarding time went from four weeks to three.',
  };
  const g = generate(base, 'Operations Manager', 'Requires Python and Salesforce.', 'transition', notes);

  expect(g.d.summary).toContain('14 agents');
  expect(g.d.summary).toContain('four weeks to three');
  expect(g.d.summary).not.toMatch(/Operations Manager/);
  expect(g.d.jobs[0].lines).toMatch(/12 new hires/);
  expect(g.d.jobs[0].lines).toContain('Onboarding time fell from four weeks to three');
  expect(g.d.jobs[0].lines).not.toMatch(/reduc|cut|saved/i);
  expect(g.d.skills).toContain('People development');
  expect(plain(g.d)).not.toMatch(/Python|Salesforce|25%|undefined/);
  expect(preservesFacts([base.jobs[0].lines, ...Object.values(notes)].join(' '), g.d.jobs[0].lines)).toBe(true);
  expect(g.base).toEqual(base);
});
it('keeps a team outcome and a goal separate from personal accomplishments', () => {
  const g = generate(base, 'Team Lead', '', 'lead', {
    'work-0-0-method': 'I built a training guide.',
    'work-0-0-outcome': 'Our team aimed to cut onboarding time by 30%.',
  });
  expect(g.d.jobs[0].lines).toContain('Our team aimed to cut onboarding time by 30%');
  expect(g.d.summary).not.toMatch(/30%/);
});
it('keeps technical details with the right employer and prioritizes demonstrated tools', () => {
  const d = {
    ...base,
    skills: 'MySQL, PostgreSQL, SQL, Query tuning, Backup and recovery',
    jobs: [
      {
        ...base.jobs[0],
        title: 'Database Administrator',
        lines: '• I was responsible for administering PostgreSQL databases.\n• I tested backups for reporting systems.',
      },
      base.jobs[0],
    ],
  };
  const g = generate(d, 'Database Administrator', '', 'professional', {
    'work-0-0-method': 'I reviewed query plans and adjusted indexes.',
    'work-0-0-outcome': 'Query time fell from 580 ms to 220 ms.',
  });

  expect(g.d.jobs[0].lines).toContain('Administered PostgreSQL');
  expect(g.d.jobs[0].lines).toContain('580 ms to 220 ms');
  expect(g.d.jobs[1].lines).not.toMatch(/query|PostgreSQL/);
  expect(g.d.skills).toContain('PostgreSQL, MySQL');
  expect(g.d.summary).toMatch(/database|PostgreSQL/i);
  expect(g.d.summary).toContain('580 ms to 220 ms');
  expect(g.d.summary).not.toMatch(/support|customer/);
});

import { competency } from '@/lib/resume-competency';
// @vitest-environment node
import { expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { parseResume, readDraft, plain } from './builder-model';
import { renderResume } from './builder-pdf';
import { sampleText, sampleJob } from '@/components/builder/sample';
import { extractResumePdf } from './server/ats-document';
import { matchJobEvidence } from './server/ats-evidence';
import { analyzeStructure } from './server/resume-quality';
import { RESUME_TEMPLATE_IDS } from './resume-templates';
const font = async (key: string) => readFile('public/internal-fonts/cjk/' + key + '.ttf.gz');
it('separates roles and rejects oversized, unknown and malformed drafts', () => {
  const d = parseResume(
    'Tara\nExperience\nAnalyst | A\n2024 – Present\n• Built models\nAssistant | B\n2021 – 2024\n• Wrote reports',
  );
  expect(d.jobs).toHaveLength(2);
  expect(plain(d)).toContain('Assistant | B\n2021 – 2024');
  for (const patch of [{ theme: 'bogus' }, { jobs: [{}] }, { name: 'a'.repeat(24001) }])
    expect(() => readDraft({ ...d, ...patch })).toThrow();
});
it('round trips selectable text in each PDF template and reproduces the public example', async () => {
  const draft = parseResume(sampleText);
  for (const theme of RESUME_TEMPLATE_IDS) {
    const { pdf, pages } = await renderResume({ ...draft, theme }, font);
    const { text } = await extractResumePdf(pdf, 24000);
    expect(pages.length).toBe(1);
    expect(text).toContain('Maya Chen');
    expect(text).toContain('25%');
    expect(analyzeStructure(text).score).toBe(96);
    const { requirements, evidence } = matchJobEvidence(text, sampleJob);
    const required = requirements.flatMap((r, i) =>
      r.kind === 'skill' && !competency({ label: r.term, kind: r.kind }) && r.importance === 'required'
        ? [evidence[i]]
        : [],
    );
    expect(required).toHaveLength(4);
    expect(required.filter((k) => k.state === 'supported')).toHaveLength(3);
  }
}, 25000);
it('uses the bundled character fonts for Chinese text', async () => {
  const { pdf } = await renderResume({ ...parseResume(sampleText), name: '李明' }, font);
  expect((await extractResumePdf(pdf, 24000)).text).toContain('李明');
});

// @vitest-environment node
import { expect, it } from 'vitest';
import { seed } from '@/components/builder/example';
import { generate } from './builder-studio';
import { renderResume } from './builder-pdf';
import { RESUME_TEMPLATE_IDS } from './resume-templates';
import { extractResumePdf } from './server/ats-document';
const fixture = generate(seed, seed.role, '', 'expert').d;
const font = async () => {
  throw Error('Unexpected font request');
};
it.each(RESUME_TEMPLATE_IDS)(
  'fits short work and project sections without changing text or font size in %s',
  async (theme) => {
    const d = { ...fixture, theme, layout: 'standard' as const };
    const result = await renderResume(d, font);
    expect(result.pages.length).toBe(1);
    const { text } = await extractResumePdf(result.pdf, 24000, 'builder');
    for (const fragment of ['68%', '84%', 'Figma', 'Harbor Studio', 'Open Forms', 'Pacific Arts College'])
      expect(text).toContain(fragment);
    const body = result.pages.flat().filter((l) => l.text);
    expect(body.every((l) => l.size! >= 10)).toBe(true);
    expect(body.every((l) => l.y >= 40)).toBe(true);
    const compact = await renderResume({ ...d, spacing: 'compact' }, font);
    expect(compact.pages.length).toBe(1);
  },
);
it('uses additional pages when needed and keeps all lines in order', async () => {
  const summary = Array.from(
    { length: 72 },
    (_, i) => 'Research note ' + (i + 1) + ' on checkout design and keyboard navigation.',
  ).join('\n');
  const d = { ...fixture, layout: 'standard' as const, summary };
  const result = await renderResume(d, font);
  expect(result.pages.length).toBeGreaterThan(1);
  const lines = result.pages
    .flat()
    .map((x) => x.text)
    .filter((t) => t?.startsWith('Research note'));
  expect(lines).toEqual(summary.split('\n'));
  const roomy = await renderResume({ ...d, spacing: 'roomy' }, font);
  expect(roomy.pages.length).toBeGreaterThanOrEqual(result.pages.length);
});

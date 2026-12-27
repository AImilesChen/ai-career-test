import { it, expect } from 'vitest';
import { buildDocx } from './resume-docx';
import { extractDocxText } from './server/resume-pipeline';
it('round trips pasted plain text and produces stable bytes on retry', () => {
  const text = 'Experience\nSQL & sales <report> – 陈';
  expect(extractDocxText(buildDocx(text))).toEqual(text);
  expect(buildDocx(text)).toEqual(buildDocx(text));
});

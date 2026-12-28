import { competency } from '@/lib/resume-competency';
import { unzipSync } from 'fflate';
import { renderResume } from '@/lib/builder-pdf';
import type { RequestData, ResultData } from '@/lib/builder-model';
import { wordParagraphs } from '@/lib/server/docx-text';
import { extractResumePdf } from '@/lib/server/ats-document';
import { builderCheck } from '@/lib/builder-check';
import { analyzeStructure } from '@/lib/server/resume-quality';
import { matchJobEvidence } from '@/lib/server/ats-evidence';

const cache = new Map<string, Uint8Array>();
async function font(key: string) {
  const known = cache.get(key);
  if (known) return known;
  const res = await fetch('/internal-fonts/cjk/' + key + '.ttf.gz', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!res.ok) throw Error('font');
  const bytes = new Uint8Array(await res.arrayBuffer());
  cache.set(key, bytes);
  return bytes;
}
async function run(data: RequestData): Promise<ResultData> {
  if (data.type === 'guide') {
    const {
      quality: { appliedSkills, listedOnly },
      score,
    } = analyzeStructure(data.text);
    const criteria: NonNullable<import('@/lib/builder-guide').Signals['criteria']> = [];
    const lines = data.text
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    const priority: string[] = [],
      unverified: string[] = [];
    let supported = 0;
    if (data.job.trim()) {
      const { requirements, evidence } = matchJobEvidence(data.text, data.job);
      requirements.forEach((r, i) => {
        const counted = r.kind === 'skill' && !competency({ label: r.term, kind: r.kind });
        const detail = evidence[i];
        criteria.push({
          term: r.term,
          kind: counted ? 'skill' : r.kind === 'skill' ? 'competency' : r.kind || 'other',
          importance: r.importance || 'unspecified',
          supported: detail.state === 'supported',
          reason: detail.rationale,
          lines: detail.spanIds.map((id) => lines[Number(id.slice(5)) - 1]).filter(Boolean),
        });
        if (!counted || r.importance !== 'required') return;
        priority.push(r.term);
        if (evidence[i]?.state === 'supported') supported++;
        else unverified.push(r.term);
      });
    }
    return {
      signals: {
        score,
        criteria,
        applied: appliedSkills,
        listed: listedOnly,
        priority,
        unverified,
        required: priority.length,
        supported,
      },
    };
  }
  if (data.type === 'render') return renderResume(data.draft, font);
  if (data.type === 'import') {
    const f = data.file;
    if (f.size > 10485760 || !f.size) throw Error('file size');
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (/\.pdf$/i.test(f.name)) return extractResumePdf(bytes, 24000, 'builder');
    if (!/\.docx$/i.test(f.name)) throw Error('format');
    let total = 0,
      count = 0;
    const files = unzipSync(bytes, {
      filter: (entry) => {
        total += entry.originalSize;
        if (total > 24000000 || ++count > 500) throw Error('archive size');
        return /^word\/(document|numbering|styles)\.xml$/.test(entry.name);
      },
    });
    return { text: wordParagraphs(files) };
  }
  const { text } = await extractResumePdf(data.pdf, 30000);
  const { requirements, evidence } = matchJobEvidence(text, data.job);
  return {
    ...builderCheck(text),
    skills: requirements.flatMap((r, i) =>
      r.kind === 'skill' && !competency({ label: r.term, kind: r.kind }) && r.importance === 'required'
        ? [{ term: r.term, state: evidence[i].state }]
        : [],
    ),
  };
}
self.onmessage = async ({ data }: { data: { id: number; payload: RequestData } }) => {
  try {
    const value = await run(data.payload);
    self.postMessage({ id: data.id, value });
  } catch {
    self.postMessage({ id: data.id, error: true });
  }
};

import { buildResumePreviewPages, type ResumePreviewLine } from '@/lib/resume-preview';
import { RESUME_PAGE_SIZE, RESUME_TEMPLATE_OPTIONS, RESUME_TEMPLATE_THEMES, type ResumeTemplate } from '@/lib/resume-templates';

function color(values: readonly [number, number, number]): string {
  return `rgb(${values.map((value) => Math.round(value * 255)).join(' ')})`;
}

function Decoration({ template, line }: { template: ResumeTemplate; line: ResumePreviewLine }) {
  if (!line.heading) return null;
  const theme = RESUME_TEMPLATE_THEMES[template];
  const accent = color(theme.accent);
  const fillY = RESUME_PAGE_SIZE.height - (line.y - 4 + line.size + 10);
  const underlineY = RESUME_PAGE_SIZE.height - (line.y - 6 + 1.4);
  return <>
    {theme.headingFill && <rect x={theme.margin - 5} y={fillY} width={theme.width + 10} height={line.size + 10} fill={accent} opacity=".09" />}
    {theme.headingMark && <rect x={theme.margin - 10} y={RESUME_PAGE_SIZE.height - (line.y - 1 + line.size + 2)} width="4" height={line.size + 2} fill={accent} />}
    {theme.headingUnderline && <rect x={theme.margin} y={underlineY} width={theme.headingUnderline} height="1.4" fill={accent} opacity=".8" />}
    {theme.headingDoubleRule && <><rect x={theme.margin} y={underlineY} width={theme.width} height=".8" fill={accent} opacity=".7" /><rect x={theme.margin} y={underlineY + 3} width={theme.width} height=".5" fill={accent} opacity=".45" /></>}
    {template === 'modern' && <rect x={theme.margin} y={RESUME_PAGE_SIZE.height - (line.y - 6 + 2)} width="38" height="2" fill={accent} />}
    {template === 'executive' && <rect x={theme.margin} y={RESUME_PAGE_SIZE.height - (line.y - 7 + 1)} width={theme.width} height="1" fill={accent} opacity=".6" />}
  </>;
}

export function ResumeTemplatePreview({ text, template, previewOnly = false }: { text: string; template: ResumeTemplate; previewOnly?: boolean }) {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const selected = RESUME_TEMPLATE_OPTIONS.find((item) => item.key === template)!;
  const accent = color(theme.accent);
  const body = color(theme.body);
  const pages = buildResumePreviewPages(text || (previewOnly ? 'No original source text was returned.' : 'No approved version text was returned.'), template);
  return <section className="resume-v5-final-preview" role="region" aria-label="Final resume preview" data-template={template}>
    <header><div><p className="resume-v5-overline">{previewOnly ? 'Original import · Preview only' : 'Final output preview'}</p><h2>{selected.name}</h2></div><span>{RESUME_PAGE_SIZE.label} · {pages.length} {pages.length === 1 ? 'page' : 'pages'}</span></header>
    <div className="resume-v5-preview-pages">
      {pages.map((lines, pageIndex) => <figure key={`${template}-${pageIndex}`}>
        <svg viewBox={`0 0 ${RESUME_PAGE_SIZE.width} ${RESUME_PAGE_SIZE.height}`} role="img" aria-label={`Resume preview page ${pageIndex + 1} of ${pages.length}`}>
          <rect width={RESUME_PAGE_SIZE.width} height={RESUME_PAGE_SIZE.height} fill="#fff" />
          {theme.topBand && <rect width={RESUME_PAGE_SIZE.width} height={theme.topBand} fill={accent} />}
          {theme.leftRail && <rect x={theme.margin - 14} y="42" width={theme.leftRail} height="708" fill={accent} opacity=".85" />}
          {theme.rightRail && <rect x={RESUME_PAGE_SIZE.width - theme.margin + 10} y="42" width={theme.rightRail} height="708" fill={accent} opacity=".75" />}
          {theme.bottomBand && <rect y={RESUME_PAGE_SIZE.height - theme.bottomBand} width={RESUME_PAGE_SIZE.width} height={theme.bottomBand} fill={accent} />}
          {lines.map((line, lineIndex) => <g key={`${pageIndex}-${lineIndex}`} data-role={line.role}>
            <Decoration template={template} line={line} />
            <text x={line.x} y={RESUME_PAGE_SIZE.height - line.y} fontFamily="Helvetica, Arial, 'Noto Sans CJK SC', sans-serif" fontSize={line.size} fill={line.heading || line.role === 'name' ? accent : body}>{line.text}</text>
          </g>)}
        </svg>
        <figcaption>Page {pageIndex + 1} of {pages.length}</figcaption>
      </figure>)}
    </div>
  </section>;
}

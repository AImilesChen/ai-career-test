'use client';

import { useEffect, useState } from 'react';
import { buildResumePreviewPages, type ResumePreviewLine } from '@/lib/resume-preview';
import { RESUME_PAGE_SIZE, RESUME_TEMPLATE_OPTIONS, RESUME_TEMPLATE_THEMES, resumeTemplateFontCss, type ResumeTemplate } from '@/lib/resume-templates';

function color(values: readonly [number, number, number]): string {
  return `rgb(${values.map((value) => Math.round(value * 255)).join(' ')})`;
}

function lineY(line: ResumePreviewLine): number {
  return RESUME_PAGE_SIZE.height - line.y;
}

function LineDecoration({ template, line }: { template: ResumeTemplate; line: ResumePreviewLine }) {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const accent = color(theme.accent);
  const y = lineY(line);
  const focused = line.section === theme.focusSection && line.role !== 'section-heading' && line.role !== 'blank';
  const groupedSkills = theme.skillsTreatment === 'grouped' && line.section === 'skills' && line.role !== 'section-heading' && line.role !== 'blank';
  const projectStack = (theme.projectTreatment === 'stack' || theme.projectTreatment === 'portfolio') && line.section === 'projects' && line.role !== 'section-heading' && line.role !== 'blank';
  const metric = theme.resultTreatment === 'accent' && line.role === 'bullet' && /\d|%|\$|×|x\b/i.test(line.text);
  const timeline = theme.experienceTreatment === 'timeline' && line.section === 'experience' && line.role !== 'section-heading' && line.role !== 'blank';
  const fillY = RESUME_PAGE_SIZE.height - (line.y - 4 + line.size + 10);
  const underlineY = RESUME_PAGE_SIZE.height - (line.y - 6 + 1.4);
  return <>
    {(focused || groupedSkills || projectStack) && <rect x={theme.margin - 5} y={y - line.size - 3} width={theme.width + 10} height={line.size + 7} rx="2" fill={accent} opacity={groupedSkills || projectStack ? '.065' : '.045'} />}
    {timeline && <><rect x={theme.margin + 2} y={y - line.size - 4} width="1" height={line.size + 8} fill={accent} opacity=".45" /><circle cx={theme.margin + 2.5} cy={y - line.size / 2} r="2.2" fill={accent} /></>}
    {metric && <rect x={theme.margin - 7} y={y - line.size} width="3" height={line.size + 2} rx="1" fill={accent} />}
    {projectStack && <rect x={theme.margin - 5} y={y - line.size - 3} width="3" height={line.size + 7} fill={accent} opacity=".8" />}
    {line.heading && theme.headingFill && <rect x={theme.margin - 5} y={fillY} width={theme.width + 10} height={line.size + 10} fill={accent} opacity=".09" />}
    {line.heading && theme.headingMark && <rect x={theme.margin - 10} y={RESUME_PAGE_SIZE.height - (line.y - 1 + line.size + 2)} width="4" height={line.size + 2} fill={accent} />}
    {line.heading && theme.headingUnderline && <rect x={theme.margin} y={underlineY} width={theme.headingUnderline} height={theme.sectionRule === 'hairline' ? '.6' : theme.sectionRule === 'strong' ? '1.5' : '1.1'} fill={accent} opacity={theme.sectionRule === 'hairline' ? '.55' : '.82'} />}
    {line.heading && theme.headingDoubleRule && <><rect x={theme.margin} y={underlineY} width={theme.width} height=".8" fill={accent} opacity=".7" /><rect x={theme.margin} y={underlineY + 3} width={theme.width} height=".5" fill={accent} opacity=".45" /></>}
    {line.heading && template === 'modern' && <rect x={theme.margin} y={underlineY - 1} width="52" height="3" fill={accent} />}
    {line.heading && template === 'executive' && <rect x={theme.margin} y={underlineY} width={theme.width} height="1" fill={accent} opacity=".6" />}
  </>;
}

function PageChrome({ template, firstPage = true }: { template: ResumeTemplate; firstPage?: boolean }) {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const accent = color(theme.accent);
  return <>
    {theme.topBand && (!theme.headerBand || firstPage) && <rect data-decoration={theme.headerBand === 'navy' ? 'executive-header-band' : 'top-band'} width={RESUME_PAGE_SIZE.width} height={theme.topBand} fill={accent} />}
    {theme.leftRail && <rect x={theme.margin - 14} y="42" width={theme.leftRail} height="708" fill={accent} opacity=".85" />}
    {theme.rightRail && <rect x={RESUME_PAGE_SIZE.width - theme.margin + 10} y="42" width={theme.rightRail} height="708" fill={accent} opacity=".75" />}
    {theme.bottomBand && <rect y={RESUME_PAGE_SIZE.height - theme.bottomBand} width={RESUME_PAGE_SIZE.width} height={theme.bottomBand} fill={accent} />}
  </>;
}

export function ResumeTemplateThumbnail({ template, name }: { template: ResumeTemplate; name: string }) {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const accent = color(theme.accent);
  const body = color(theme.body);
  const center = theme.headerAlign === 'center';
  const left = theme.margin;
  const nameX = center ? RESUME_PAGE_SIZE.width / 2 : left;
  return <svg className="resume-template-thumbnail" viewBox={`0 0 ${RESUME_PAGE_SIZE.width} ${RESUME_PAGE_SIZE.height}`} role="img" aria-label={`${name} thumbnail`} data-template-thumbnail={template}>
    <rect width={RESUME_PAGE_SIZE.width} height={RESUME_PAGE_SIZE.height} rx="8" fill="#fff" />
    <PageChrome template={template} />
    <text x={nameX} y="96" textAnchor={center ? 'middle' : 'start'} fontFamily={resumeTemplateFontCss(template)} fontWeight="700" fontSize={theme.nameSize * 1.55} fill={theme.headerInverted ? '#fff' : accent}>ALEX CHEN</text>
    <rect x={left} y="126" width={theme.width * .62} height="7" rx="3" fill={theme.headerInverted ? '#fff' : body} opacity=".42" />
    {[178, 320, 502].map((y, index) => <g key={y}>
      {theme.headingFill && <rect x={left - 5} y={y - 19} width={theme.width + 10} height="28" fill={accent} opacity=".09" />}
      {theme.headingMark && <rect x={left - 10} y={y - 16} width="5" height="22" fill={accent} />}
      <rect x={left} y={y} width={index === 1 && theme.sectionRule === 'short' ? 92 : theme.sectionRule === 'double' ? theme.width : 132} height={theme.sectionRule === 'hairline' ? '2' : '6'} rx="2" fill={accent} opacity=".9" />
      {theme.sectionRule === 'double' && <rect x={left} y={y + 10} width={theme.width} height="2" fill={accent} opacity=".5" />}
      {[0, 1, 2, 3].map((row) => <rect key={row} x={left + (theme.experienceTreatment === 'timeline' ? 16 : 0)} y={y + 30 + row * (theme.density === 'compact' ? 18 : theme.density === 'open' ? 26 : 22)} width={theme.width * (row % 2 ? .74 : .92)} height="6" rx="3" fill={body} opacity={row === 0 ? '.62' : '.32'} />)}
      {theme.experienceTreatment === 'timeline' && <rect x={left + 5} y={y + 24} width="2" height="82" fill={accent} opacity=".45" />}
    </g>)}
  </svg>;
}

type PreviewZoom = 'fit' | number;
const ACTUAL_LETTER_WIDTH_PX = RESUME_PAGE_SIZE.width * (96 / 72);
const MIN_ZOOM = 50;
const MAX_ZOOM = 200;
const ZOOM_STEP = 25;

export function ResumeTemplatePreview({ text, template, previewOnly = false }: { text: string; template: ResumeTemplate; previewOnly?: boolean }) {
  const [renderedTemplate, setRenderedTemplate] = useState(template);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState<PreviewZoom>('fit');
  const rendering = renderedTemplate !== template;

  useEffect(() => {
    if (!rendering) return;
    const timer = window.setTimeout(() => {
      setRenderedTemplate(template);
      setCurrentPage(0);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [rendering, template]);

  useEffect(() => {
    setCurrentPage(0);
  }, [text, previewOnly]);

  const theme = RESUME_TEMPLATE_THEMES[renderedTemplate];
  const selected = RESUME_TEMPLATE_OPTIONS.find((item) => item.key === renderedTemplate)!;
  const requested = RESUME_TEMPLATE_OPTIONS.find((item) => item.key === template)!;
  const accent = color(theme.accent);
  const body = color(theme.body);
  const pages = buildResumePreviewPages(text || (previewOnly ? 'No original source text was returned.' : 'No approved version text was returned.'), renderedTemplate);
  const pageIndex = Math.min(currentPage, pages.length - 1);
  const lines = pages[pageIndex];
  const numericZoom = zoom === 'fit' ? 100 : zoom;
  const pageWidth = zoom === 'fit' ? '100%' : `${ACTUAL_LETTER_WIDTH_PX * (zoom / 100)}px`;

  function changeZoom(direction: -1 | 1) {
    setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, numericZoom + direction * ZOOM_STEP)));
  }

  return <section className="resume-v5-final-preview" role="region" aria-label="Final resume preview" data-template={renderedTemplate} data-render-state={rendering ? 'rendering' : 'rendered'}>
    <header>
      <div><p className="resume-v5-overline">{previewOnly ? 'Original import · Preview only' : 'Final output preview'}</p><h2>{selected.name}</h2></div>
      <div className="resume-v5-preview-meta">
        <span>{RESUME_PAGE_SIZE.label} · {pages.length} {pages.length === 1 ? 'page' : 'pages'}</span>
        <strong className={`resume-v5-preview-parity ${previewOnly || rendering ? 'is-pending' : 'is-matched'}`}><span aria-hidden="true">{previewOnly ? 'i' : rendering ? '↻' : '✓'}</span> {previewOnly ? 'Original source preview — not exportable' : rendering ? 'Updating preview to match the selected template…' : 'Preview matches exported PDF'}</strong>
        <small role="status" aria-label="Template rendering status" aria-live="polite">{rendering ? `Rendering ${requested.name}…` : `Rendered ${selected.name}`}</small>
      </div>
    </header>
    <div className="resume-v5-preview-toolbar" role="toolbar" aria-label="Preview controls">
      <div className="resume-v5-zoom-controls">
        <button type="button" aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}>Fit width</button>
        <button type="button" aria-pressed={zoom === 100} onClick={() => setZoom(100)}>100%</button>
        <button type="button" aria-label="Zoom out" disabled={zoom !== 'fit' && zoom <= MIN_ZOOM} onClick={() => changeZoom(-1)}>−</button>
        <output aria-live="polite">{zoom === 'fit' ? 'Fit width' : `${zoom}%`}</output>
        <button type="button" aria-label="Zoom in" disabled={zoom !== 'fit' && zoom >= MAX_ZOOM} onClick={() => changeZoom(1)}>+</button>
      </div>
      <div className="resume-v5-page-controls">
        <button type="button" aria-label="Previous page" disabled={pageIndex === 0} onClick={() => setCurrentPage((page) => Math.max(0, page - 1))}>‹</button>
        <output aria-label="Current page" aria-live="polite">Page {pageIndex + 1} of {pages.length}</output>
        <button type="button" aria-label="Next page" disabled={pageIndex >= pages.length - 1} onClick={() => setCurrentPage((page) => Math.min(pages.length - 1, page + 1))}>›</button>
      </div>
    </div>
    <div className="resume-v5-preview-viewport">
      <figure data-testid="resume-preview-page" data-preview-zoom={zoom} style={{ width: pageWidth }}>
        <svg viewBox={`0 0 ${RESUME_PAGE_SIZE.width} ${RESUME_PAGE_SIZE.height}`} role="img" aria-label={`Resume preview page ${pageIndex + 1} of ${pages.length}`}>
          <rect width={RESUME_PAGE_SIZE.width} height={RESUME_PAGE_SIZE.height} fill="#fff" />
          <PageChrome template={renderedTemplate} firstPage={pageIndex === 0} />
          {lines.map((line, lineIndex) => {
            const inverted = theme.headerInverted && (line.role === 'name' || line.role === 'contact') && lineY(line) <= (theme.topBand || 0);
            return <g key={`${pageIndex}-${lineIndex}`} data-role={line.role} data-section={line.section || undefined}>
              <LineDecoration template={renderedTemplate} line={line} />
              <text x={line.x} y={lineY(line)} fontFamily={resumeTemplateFontCss(renderedTemplate)} fontWeight={line.role === 'name' || line.role === 'section-heading' || line.role === 'experience-heading' ? '700' : '400'} fontSize={line.size} fill={inverted ? '#fff' : line.heading || line.role === 'name' ? accent : body}>{line.text}</text>
            </g>;
          })}
        </svg>
        <figcaption>Page {pageIndex + 1} of {pages.length}</figcaption>
      </figure>
    </div>
  </section>;
}

'use client';

import { useEffect, useMemo, useState } from 'react';

type ReportSectionLink = {
  id: string;
  title: string;
};

export function SampleReportNavigation({ sections }: { sections: ReadonlyArray<ReportSectionLink> }) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeIndex = Math.max(0, sections.findIndex((section) => section.id === activeId));
  const activeSection = sections[activeIndex] ?? sections[0];
  const sectionCount = sections.length;
  const numberedSections = useMemo(() => sections.map((section, index) => ({
    ...section,
    number: String(index + 1).padStart(2, '0'),
  })), [sections]);

  useEffect(() => {
    let frame = 0;

    const updateActiveSection = () => {
      const anchorOffset = window.innerWidth <= 980 ? 140 : 120;
      let nextId = sections[0]?.id ?? '';

      for (const section of sections) {
        const element = document.getElementById(section.id);
        if (!element) continue;
        const bounds = element.getBoundingClientRect();
        if (bounds.top === 0 && bounds.height === 0) continue;
        if (bounds.top > anchorOffset) break;
        nextId = section.id;
      }

      setActiveId(nextId);
    };

    const scheduleUpdate = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateActiveSection);
    };

    const hashId = window.location.hash.slice(1);
    if (sections.some((section) => section.id === hashId)) setActiveId(hashId);
    else updateActiveSection();

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('hashchange', scheduleUpdate);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('hashchange', scheduleUpdate);
    };
  }, [sections]);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  const selectSection = (id: string) => {
    setActiveId(id);
    setMobileOpen(false);
    window.setTimeout(() => document.getElementById(id)?.focus({ preventScroll: true }), 0);
  };

  const links = numberedSections.map((section) => <a
    href={`#${section.id}`}
    key={section.id}
    aria-current={section.id === activeId ? 'location' : undefined}
    onClick={() => selectSection(section.id)}
  >
    <span>{section.number}</span>
    {section.title}
  </a>);

  return <>
    <aside className="sample-report-toc panel">
      <strong>Report contents</strong>
      <nav aria-label="Sample report sections">{links}</nav>
    </aside>

    <div className="sample-report-mobile-toc">
      <button
        type="button"
        className="sample-report-mobile-toc-trigger"
        aria-label="Choose report section"
        aria-expanded={mobileOpen}
        aria-controls="sample-report-mobile-section-list"
        onClick={() => setMobileOpen((open) => !open)}
      >
        <span className="sample-report-mobile-toc-count">{String(activeIndex + 1).padStart(2, '0')} / {String(sectionCount).padStart(2, '0')}</span>
        <strong>{activeSection?.title}</strong>
        <span className="sample-report-mobile-toc-label">Sections <span aria-hidden="true">⌄</span></span>
      </button>
      {mobileOpen && <div className="sample-report-mobile-toc-panel panel" id="sample-report-mobile-section-list">
        <nav aria-label="Mobile sample report sections">{links}</nav>
      </div>}
    </div>
  </>;
}

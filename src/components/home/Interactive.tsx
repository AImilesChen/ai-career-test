'use client';
import { Children, useState, useRef, type ReactNode, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Icon } from './Icon';
import { AuthControls } from '../AuthControls';
import { TrackedLink } from '../TrackedLink';
import { HomeTools } from './HomeTools';
import { categories } from './categories';

export function HomeNav() {
  const [expanded, toggle] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded && !showTools) return;
    const dismiss = (e: Event) => {
      if (!tools.current?.contains(e.target as Node)) setShowTools(false);
      if (!nav.current?.contains(e.target as Node)) toggle(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [expanded, showTools]);
  return (
    <div className="career-home">
      <header
        ref={nav}
        onKeyDown={(e) => {
          if (showTools && e.key === 'Escape') {
            setShowTools(false);
            toolsButton.current?.focus();
          } else if (expanded && e.key === 'Escape') {
            toggle(false);
            trigger.current?.focus();
          }
        }}
      >
        <div className={'wrap nav' + (expanded ? ' open' : '')}>
          <a href="#main" aria-label="AI Career Test home" onClick={() => toggle(false)}>
            <span className="brand">
              <Image src="/home/mark.webp" width={38} height={33} unoptimized alt="" />
              AI Career Test
            </span>
          </a>
          <button
            id="menu"
            ref={trigger}
            aria-label="Menu"
            aria-controls="links"
            aria-expanded={expanded}
            onClick={() => {
              setShowTools(false);
              toggle(!expanded);
            }}
          >
            <Icon name={expanded ? 'XMark' : 'Bars3'} />
          </button>
          <nav
            id="links"
            aria-label="Primary"
            onClick={(e) => {
              if ((e.target as Element).closest('a')) {
                toggle(false);
                setShowTools(false);
              }
            }}
          >
            <TrackedLink
              className="home-checker"
              href="/ats-resume-checker"
              prefetch={false}
              analyticsEvent="navigation_click"
              analyticsProperties={{ destination: '/ats-resume-checker', placement: 'home_header' }}
            >
              ATS Resume Checker
            </TrackedLink>
            <div ref={tools} className="home-dropdown">
              <button
                ref={toolsButton}
                aria-expanded={showTools}
                aria-controls="tool-panel"
                onClick={() => setShowTools(!showTools)}
              >
                Career tools
              </button>
              <div id="tool-panel" hidden={!showTools}>
                <HomeTools menu />
                <Link href="/workspace?tab=tools#career-toolkit" prefetch={false}>
                  Open my toolkit <Icon name="ArrowRight" />
                </Link>
              </div>
            </div>
            <a href="#how">How it works</a>
            <a href="#careers">Explore careers</a>
            <a href="#report">Sample report</a>
            <Link href="/pricing" prefetch={false}>
              Pricing
            </Link>
            <Link href="/blog" prefetch={false}>
              Blog
            </Link>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="signin">
            <AuthControls compact />
          </div>
        </div>
      </header>
    </div>
  );
}

export function CareerLibrary() {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, select] = useState(0);
  const category = categories[index];
  return (
    <>
      <div className="gallery">
        {categories.map(({ cell, title, description }, i) => (
          <button
            key={title}
            className="category"
            aria-haspopup="dialog"
            onClick={() => {
              select(i);
              ref.current?.showModal();
            }}
          >
            <span
              style={{
                backgroundPosition: ((cell % 4) * 100) / 3 + '% ' + (Math.floor(cell / 4) * 100) / 3 + '%',
              }}
            />
            <b>{title}</b>
            <Icon name="ArrowUpRight" />
            <span className="jobcopy">{description}</span>
          </button>
        ))}
      </div>
      <dialog id="category" ref={ref} aria-label={category.title}>
        <div className="modalhead">
          <h2>{category.title}</h2>
          <button aria-label="Close" onClick={() => ref.current?.close()}>
            <Icon name="XMark" />
          </button>
        </div>
        <div key={category.title} className="joblist">
          {category.jobs.map(({ title, summary }, i) => (
            <details key={title} open={i === 0}>
              <summary>
                <span>{title}</span>
                <Icon name="Plus" />
              </summary>
              <p>{summary}</p>
            </details>
          ))}
        </div>
        <Link href="/careers" prefetch={false} className="inline">
          Browse all careers <Icon name="ArrowRight" />
        </Link>
        <small>
          Adapted from the <a href="https://www.onetcenter.org/database.html">O*NET® 31.1 Database</a> by
          USDOL/ETA under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.{' '}
          <a href="/home/occupation-credits.txt">Credits and changes</a>
        </small>
      </dialog>
    </>
  );
}

export function SampleBook({ children }: { children: ReactNode }) {
  const pages = Children.toArray(children);
  const [i, select] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  function jump(n: number) {
    select(Math.max(0, Math.min(n, pages.length - 1)));
    if (ref.current) ref.current.scrollTop = 0;
  }
  return (
    <>
      <div className="book">
        <div aria-hidden="true">
          {[2, 0, 1].map((j) => (
            <div key={j} className="mini">
              {pages[j]}
            </div>
          ))}
        </div>
        <button
          className="book-open"
          aria-label="Enlarge the three sample report pages"
          aria-haspopup="dialog"
          onClick={() => {
            jump(0);
            ref.current?.showModal();
          }}
        >
          <span className="zoom">
            <Icon name="MagnifyingGlassPlus" />
          </span>
        </button>
      </div>
      <dialog
        id="pages"
        aria-label="Sample insights"
        ref={ref}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') jump(i + 1);
          if (e.key === 'ArrowLeft') jump(i - 1);
        }}
      >
        <div className="modalhead">
          <b>Sample insights</b>
          <button aria-label="Close" onClick={() => ref.current?.close()}>
            <Icon name="XMark" />
          </button>
        </div>
        <div className="viewer">{pages[i]}</div>
        <div className="modalfoot">
          <button disabled={!i} aria-label="Previous sample page" onClick={() => jump(i - 1)}>
            <Icon name="ArrowLeft" />
          </button>
          <span aria-live="polite">
            {i + 1} of {pages.length}
          </span>
          <button disabled={i === pages.length - 1} aria-label="Next sample page" onClick={() => jump(i + 1)}>
            <Icon name="ArrowRight" />
          </button>
        </div>
      </dialog>
    </>
  );
}

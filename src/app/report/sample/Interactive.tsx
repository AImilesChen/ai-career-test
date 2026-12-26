/* eslint-disable @next/next/no-img-element -- pre-sized, local sample assets */
'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { TrackedLink } from '@/components/TrackedLink';
import { CONSENT_OPEN_EVENT } from '@/lib/consent';
import { Icon } from './Icon';
import { roles, slides } from './data';

export function TestLink({ placement }: { placement: string }) {
  return (
    <TrackedLink
      href="/test"
      prefetch={false}
      className="sr-primary start"
      analyticsEvent="content_cta_click"
      analyticsProperties={{ content_type: 'sample_report', placement, destination: '/test' }}
    >
      Start Free Career Test <Icon name="ArrowRight" />
    </TrackedLink>
  );
}

export function SampleHeader() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function dismiss(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        document.getElementById('menu')?.focus();
      }
    }
    function outside(e: Event) {
      if (e.target instanceof Element && !e.target.closest('.report-example header')) setOpen(false);
    }
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  return (
    <header>
      <div className="sr-wrap top">
        <Link prefetch={false} className="sr-brand" href="/">
          <img src="/home/mark.webp" alt="" />
          AI Career Test
        </Link>
        <nav
          id="nav"
          className={open ? 'shown' : ''}
          aria-label="Report navigation"
          onClick={() => setOpen(false)}
        >
          <a href="#matches">Career matches</a>
          <a href="#compare">Compare careers</a>
          <a href="#preview">Report preview</a>
          <a href="#faq">FAQ</a>
          <Link prefetch={false} className="mobileWorkspace" href="/workspace">
            My workspace
          </Link>
        </nav>
        <Link prefetch={false} className="signin" href="/workspace">
          My workspace <Icon name="ArrowUpRight" />
        </Link>
        <button
          id="menu"
          aria-controls="nav"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Close navigation' : 'Open navigation'}
        >
          <Icon name="Bars3" />
        </button>
      </div>
    </header>
  );
}

function cycle(e: KeyboardEvent<HTMLDivElement>) {
  if (
    !(e.target instanceof HTMLButtonElement) ||
    !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)
  )
    return;
  e.preventDefault();
  const items = Array.from(e.currentTarget.querySelectorAll('button'));
  const delta = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1;
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? items.length - 1
        : (items.indexOf(e.target) + delta + items.length) % items.length;
  items[next].focus();
  items[next].click();
}

type Role = (typeof roles)[number];
export function Scores({ role }: { role: Role }) {
  return (
    <div className="micro">
      {['Interests', 'Work style', 'Skills'].map((name, i) => (
        <div key={name}>
          {name}
          <span>
            <i style={{ width: role.scores[i] + '%' }} />
          </span>
          {role.scores[i]}
        </div>
      ))}
    </div>
  );
}
export function CareerMatches() {
  const [active, setActive] = useState(0);
  return (
    <div className="matchgrid">
      <div>
        <div id="jobtabs" role="group" aria-label="Select a career" onKeyDown={cycle}>
          {roles.map((r, i) => (
            <button
              key={r.title}
              aria-pressed={active === i}
              aria-controls={'career-' + i}
              onClick={(e) => {
                setActive(i);
                e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
              }}
            >
              <img src={r.art} alt="" loading="lazy" />
              <span>{r.title}</span>
              <b>{r.score}</b>
              <Icon name="ChevronRight" />
            </button>
          ))}
        </div>
        <p className="method">
          Scores reflect interests (65%), work style (20%) and self-rated skills (15%). They don’t predict
          hiring chances.
        </p>
        <Link prefetch={false} href="/methodology" className="textlink">
          How matching works <Icon name="ArrowUpRight" />
        </Link>
      </div>
      {roles.map((r, i) => (
        <article
          key={r.title}
          className="careerDetail"
          hidden={i !== active}
          id={'career-' + i}
          aria-labelledby={'role-' + i}
        >
          <div className="jobhero">
            <img src={r.art} alt="" loading="lazy" />
            <div>
              <div className="jobtitle">
                <h3 id={'role-' + i}>{r.title}</h3>
                <div className="sr-score">
                  <b>{r.score}</b>
                  <span>/100</span>
                </div>
              </div>
              <Scores role={r} />
            </div>
          </div>
          <div className="jobbody">
            <h4>Why this career fits</h4>
            <p>{r.evidence}</p>
            <div className="sr-cost">
              <h4>What to weigh up</h4>
              <p>{r.friction}</p>
            </div>
            <details>
              <summary>Daily work, entry skills &amp; growth</summary>
              <h4>What the work involves</h4>
              <p>{r.work}</p>
              <h4>What to look for in a posting</h4>
              <p>{r.filter}</p>
              <h4>What readiness looks like</h4>
              <p>{r.readiness}</p>
              <h4>Where the role could lead</h4>
              <p>{r.trajectory}</p>
            </details>
          </div>
        </article>
      ))}
    </div>
  );
}

export function ReportViewer() {
  const [pos, setPos] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const x = useRef(0);
  const move = (delta: number) => setPos((i) => (i + delta + slides.length) % slides.length);
  function swipe(e: TouchEvent) {
    const dx = e.changedTouches[0].clientX - x.current;
    if (Math.abs(dx) > 42) {
      e.preventDefault();
      move(dx < 0 ? 1 : -1);
    }
  }
  const slide = slides[pos],
    label = slide.label + ', sample page ' + slide.p;
  return (
    <>
      <section className="sr-preview" id="preview">
        <div className="sr-wrap viewer space">
          <div>
            <div className="sr-eyebrow">Inside the sample PDF</div>
            <h2>Read the report</h2>
            <p className="sub">
              Browse six highlights or open the complete 25-page sample. Your own report will reflect your
              answers and may vary in length.
            </p>
            <div id="pagelist" role="group" aria-label="Report highlights" onKeyDown={cycle}>
              {slides.map((s, i) => (
                <button key={s.p} aria-pressed={i === pos} onClick={() => setPos(i)}>
                  <span>{String(s.p).padStart(2, '0')}</span>
                  {s.label}
                  <Icon name="ChevronRight" />
                </button>
              ))}
            </div>
            <div className="pdfactions">
              <a className="sr-primary pdf" href="/sample-career-report.pdf" target="_blank" rel="noopener">
                Open Full Sample PDF <Icon name="ArrowUpRight" />
              </a>
              <a
                className="textlink pdf"
                href="/sample-career-report.pdf"
                download="Sample-Career-Test-Report.pdf"
              >
                <Icon name="ArrowDownTray" /> Download
              </a>
            </div>
          </div>
          <div className="viewerPaper">
            <button
              onClick={() => dialog.current?.showModal()}
              onTouchStart={(e) => {
                x.current = e.touches[0].clientX;
              }}
              onTouchEnd={swipe}
              id="expand"
              aria-label="Enlarge this page"
            >
              <img id="sheet" src={slide.src} loading="lazy" alt={label} />
              <span>
                <Icon name="MagnifyingGlassPlus" />
              </span>
            </button>
            <div className="controls">
              <button onClick={() => move(-1)} id="prev" aria-label="Previous highlight">
                <Icon name="ArrowLeft" />
              </button>
              <strong id="pagenum" aria-live="polite">
                {slide.label} · {pos + 1} / {slides.length}
              </strong>
              <button onClick={() => move(1)} id="next" aria-label="Next highlight">
                <Icon name="ArrowRight" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <dialog
        ref={dialog}
        id="zoom"
        aria-label={label}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <button id="close" aria-label="Close page" onClick={() => dialog.current?.close()}>
          <Icon name="XMark" />
        </button>
        <img alt={label} src={slide.src} loading="lazy" />
      </dialog>
    </>
  );
}

export function SampleActions() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const get = (id: string) => document.getElementById(id);
    const matches = get('matches'),
      finish = document.querySelector('.report-example .sr-finish'),
      skip = [get('preview'), get('options')];
    if (!matches || !finish) return;
    const update = () =>
      setVisible(
        matches.getBoundingClientRect().top < 0 &&
          finish.getBoundingClientRect().top > innerHeight - 100 &&
          !skip.some((el) => {
            const rect = el?.getBoundingClientRect();
            return rect && rect.top < innerHeight * 0.6 && rect.bottom > 180;
          }),
      );
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return (
    <>
      <footer>
        <div className="sr-wrap">
          <Link prefetch={false} href="/" className="sr-brand">
            <img src="/home/mark.webp" alt="" />
            AI Career Test
          </Link>
          <Link prefetch={false} href="/methodology#data-sources">
            Methodology &amp; attribution
          </Link>
          <Link prefetch={false} href="/pricing">
            Pricing
          </Link>
          <Link prefetch={false} href="/support">
            Support
          </Link>
          <Link prefetch={false} href="/privacy">
            Privacy
          </Link>
          <Link prefetch={false} href="/terms">
            Terms
          </Link>
          <button onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>Cookie choices</button>
        </div>
      </footer>
      <div className={visible ? 'dock sr-visible' : 'dock'}>
        <TestLink placement="mobile_dock" />
      </div>
    </>
  );
}

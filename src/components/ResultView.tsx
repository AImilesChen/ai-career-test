/* eslint-disable @next/next/no-img-element -- existing static Workers assets */
'use client';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { api, ApiError, type AssessmentResult } from '@/lib/api';
import { paidOption, purchaseAction, resultPath, type PaidOption } from '@/lib/continuation';
import { CONSENT_OPEN_EVENT } from '@/lib/consent';
import { clearScanReturn } from './resume/ScanAccess';
import { PaidReportPanel } from './PaidReportPanel';
import { Icon } from './results/Icon';
import { Matches } from './results/Matches';
import { Profile } from './results/Profile';
import { resultsModel, type Model } from './results/model';
import './results/results.css';

function Header({ paid }: { paid: boolean }) {
  const [open, set] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        set(false);
        menu.current?.focus();
      }
    }
    function outside(e: Event) {
      if (e.target instanceof Element && !e.target.closest('.free-results header')) set(false);
    }
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  return (
    <header>
      <div className="wrap top">
        <Link prefetch={false} className="resultsBrand" href="/">
          <img src="/home/mark.webp" alt="" />
          AI Career Test
        </Link>
        <nav id="nav" className={open ? 'open' : ''} aria-label="Your results" onClick={() => set(false)}>
          <a href="#matches" aria-current="location">
            Career matches
          </a>
          <a href="#profile">Your profile</a>
          <a href="#full-report">{paid ? 'My full report' : 'Full report'}</a>
          <a href="#tools">Career tools</a>
          <Link prefetch={false} className="mobile" href="/workspace">
            My workspace <Icon name="ArrowUpRight" />
          </Link>
        </nav>
        <Link prefetch={false} className="workspace" href="/workspace">
          <Icon name="Squares2X2" />
          My workspace
        </Link>
        <button
          ref={menu}
          className="mobile"
          id="menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="nav"
          onClick={() => set(!open)}
        >
          <Icon name="Bars3" />
        </button>
      </div>
    </header>
  );
}
function Selected({ data, plan }: { data: AssessmentResult; plan: PaidOption }) {
  const item = data.reportAccess;
  if (!item) return null;
  const action = purchaseAction({ ...item, id: data.id, title: '', date: data.createdAt }, plan);
  if (item.access !== 'free' && plan === 'report') return null;
  const href = action?.href || '/checkout?plan=' + plan + '&assessment_id=' + encodeURIComponent(data.id);
  return (
    <aside className="wrap accessBox" aria-label="Selected option">
      <div className="resultLabel">{action ? 'Your purchase' : 'Your selection'}</div>
      <h2>{plan === 'resume' ? 'Resume Direction Pack · $19.99' : 'Full Career Report · $9.99'}</h2>
      <p>
        {action
          ? 'Check access for this result.'
          : 'Your results are free to read. Review the one-time price before you pay.'}
      </p>
      <div className="quick">
        <Link prefetch={false} href={href}>
          {action?.label || 'Review order'}
        </Link>
        <Link prefetch={false} href={'/pricing?assessment_id=' + encodeURIComponent(data.id)}>
          Change option
        </Link>
        <Link prefetch={false} onClick={clearScanReturn} href={resultPath(data.id)}>
          Stay with free results
        </Link>
      </div>
    </aside>
  );
}
function Offer({ model, id }: { model: Model; id: string }) {
  const [a, b] = model.roles;
  const gap = a?.score != null && b?.score != null ? Math.abs(a.score - b.score) : null;
  const pitch = model.limited
    ? 'Explore how these examples differ and what to try before narrowing your options.'
    : gap === 0
      ? 'Your first two matches have the same rounded score. See where their responsibilities and requirements differ.'
      : gap !== null && gap <= 5
        ? a.title +
          ' and ' +
          b.title +
          ' are ' +
          gap +
          ' point' +
          (gap === 1 ? '' : 's') +
          ' apart. See where the work differs and what could tip your decision.'
        : 'Explore what each role involves, which skills to develop and what could tip your decision.';
  const features = [
    model.limited ? 'Unranked examples' : 'Career matches',
    'Interest profile',
    ...(model.roles.length > 1 ? ['Basic career comparison'] : []),
  ];
  const paid = ['In-depth career analysis', 'Skill priorities and a 90-day plan', 'Complete report PDF'];
  const yes = (
    <span role="img" aria-label="Included">
      <Icon name="CheckCircle" />
    </span>
  );
  return (
    <>
      <div className="showcase">
        <div className="showart">
          <img className="paper2" src="/sample/page-7.jpg" loading="lazy" alt="" />
          <img
            className="paper1"
            src="/sample-career-report-preview.jpg"
            loading="lazy"
            alt="Cover of the sample career report"
          />
          <svg viewBox="0 0 50 50" aria-hidden="true">
            <path
              d="M4 27 11 5 M18 35 39 12 M30 46 49 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="offer">
          <div className="resultLabel">
            <i />
            Full career report
          </div>
          <h2>{model.limited ? 'What should you explore next?' : 'Which path should you pursue?'}</h2>
          <p>{pitch}</p>
          <ul>
            <li>
              <Icon name="CheckCircle" />
              Deeper analysis of your career options
            </li>
            <li>
              <Icon name="CheckCircle" />
              Skills to build and trade-offs to consider
            </li>
            <li>
              <Icon name="CheckCircle" />A personal 90-day plan and downloadable PDF
            </li>
          </ul>
          <div className="offerButtons">
            <Link
              className="resultCta gold"
              prefetch={false}
              href={'/checkout?plan=report&assessment_id=' + encodeURIComponent(id)}
            >
              Get my full report <span>·</span> $9.99 <Icon name="ArrowRight" />
            </Link>
            <Link prefetch={false} href="/report/sample" target="_blank" rel="noreferrer">
              <Icon name="BookOpen" />
              View sample report
            </Link>
          </div>
          <small>One-time payment. No subscription.</small>
        </div>
      </div>
      <details className="included">
        <summary>
          What’s included in each report? <Icon name="ChevronDown" />
        </summary>
        <table>
          <thead>
            <tr>
              <th>What you get</th>
              <th>Free</th>
              <th>Full report</th>
            </tr>
          </thead>
          <tbody>
            {[...features, ...paid].map((s, i) => (
              <tr key={s}>
                <td>{s}</td>
                <td>{i < features.length ? yes : '—'}</td>
                <td>{yes}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Link prefetch={false} className="plain" href={'/pricing?assessment_id=' + encodeURIComponent(id)}>
          View report options <Icon name="ArrowRight" />
        </Link>
      </details>
    </>
  );
}
function Report({ data, model, plan }: { data: AssessmentResult; model: Model; plan?: PaidOption }) {
  const access = data.reportAccess;
  const paid = access && access.access !== 'free';
  return (
    <section id="full-report" className="wrap" data-testid="full-report">
      {!access || (!paid && access.processing) ? (
        <div className="accessBox">
          <h2>{access ? 'We’re confirming your order' : 'We couldn’t verify report access'}</h2>
          <p>Your saved results are available above. Check My Reports before placing an order.</p>
          <div className="quick">
            <Link prefetch={false} href="/workspace?tab=reports">
              My Reports
            </Link>
            <button onClick={() => location.reload()}>Check again</button>
          </div>
        </div>
      ) : paid ? (
        <PaidReportPanel
          assessmentId={data.id}
          autoStart={!access.ready}
          saved={access.ready}
          showUpgrade={access.access === 'report' && !access.processing && !!access.upgradeUntil}
        />
      ) : plan === 'resume' ? (
        <div className="accessBox">
          <h2>Your pack includes the full report</h2>
          <Link prefetch={false} href="/report/sample" target="_blank" rel="noreferrer">
            View sample report
          </Link>
        </div>
      ) : (
        <Offer id={data.id} model={model} />
      )}
    </section>
  );
}
function Tools() {
  return (
    <section id="tools" className="wrap" data-testid="career-path">
      <div className="resultLabel">
        <i />
        Career tools
      </div>
      <h2>Where would you like to start?</h2>
      <div className="tools">
        <Link prefetch={false} href="/careers">
          <Icon name="Briefcase" />
          <strong>
            Explore careers <Icon name="ArrowUpRight" />
          </strong>
          <span>Look up daily tasks and entry requirements.</span>
          <small>Free</small>
        </Link>
        <Link prefetch={false} href="/ats-resume-checker">
          <Icon name="DocumentMagnifyingGlass" />
          <strong>
            Check my resume <Icon name="ArrowUpRight" />
          </strong>
          <span>See how an applicant tracking system reads it.</span>
          <small>Free check</small>
        </Link>
        <Link prefetch={false} href="/resume-templates">
          <Icon name="DocumentText" />
          <strong>
            Resume templates <Icon name="ArrowUpRight" />
          </strong>
          <span>Find a layout for your next application.</span>
          <small>Free previews</small>
        </Link>
        <Link prefetch={false} href="/interview-prep">
          <Icon name="ChatBubbleLeftRight" />
          <strong>
            Interview prep <Icon name="ArrowUpRight" />
          </strong>
          <span>Explore sample questions and answer guides.</span>
          <small>Free guides</small>
        </Link>
      </div>
      <div className="extra">
        <Link prefetch={false} href="/workspace/resumes/new">
          Build a resume <span>{process.env.NEXT_PUBLIC_PRO_PREVIEW==='1'?'Career Pro or existing pack':'Sign in · Resume Direction Pack'}</span>
          <Icon name="ArrowUpRight" />
        </Link>
        <Link prefetch={false} href="/growth">
          Career growth plan <span>Sign in · Eligible plans</span>
          <Icon name="ArrowUpRight" />
        </Link>
        <Link prefetch={false} href="/workspace?tab=tools#career-toolkit">
          All tools <Icon name="ArrowUpRight" />
        </Link>
      </div>
    </section>
  );
}
function Result({ data, plan }: { data: AssessmentResult; plan?: PaidOption }) {
  const model = resultsModel(data);
  const [included, setIncluded] = useState(false);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_PRO_PREVIEW !== '1' || data.reportAccess?.access !== 'free' || data.reportAccess.processing) return;
    const controller = new AbortController();
    void fetch('/v1/membership', {cache: 'no-store', signal:controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        if (!controller.signal.aborted && value?.active && !value.assessment &&
            value.choices?.some((item:{id:string}) => item.id === data.id)) setIncluded(true);
      }).catch(() => {});
    return () => controller.abort();
  }, [data.id, data.reportAccess]);
  const paid = data.reportAccess && data.reportAccess.access !== 'free';
  useEffect(() => {
    if (location.hash === '#full-report') document.getElementById('full-report')?.scrollIntoView?.();
  }, []);
  return (
    <div className="free-results">
      <Header paid={!!paid} />
      <main id="main">
        {plan && !included && <Selected data={data} plan={plan} />}
        {paid && (
          <div className="wrap purchased">
            <a className="plain" href="#full-report">
              {data.reportAccess?.ready ? 'Read my full report' : 'View report status'}{' '}
              <Icon name="ArrowRight" />
            </a>
          </div>
        )}
        <Matches model={model} completed={data.dataVersion === 'question-bank-v3.0.0'} />
        <Profile model={model} data={data} />
        {included ? <section className="wrap" id="full-report">
          <div className="accessBox">
            <h2>Your membership includes one full report</h2>
            <p>Choose a completed test in Membership. The selection is permanent.</p>
            <Link className="resultCta" href="/workspace?tab=membership">Choose my test <Icon name="ArrowRight"/></Link>
          </div>
        </section> : <Report data={data} model={model} plan={plan} />}
        <Tools />
      </main>
      <footer>
        <div className="wrap">
          <Link className="resultsBrand" prefetch={false} href="/">
            <img src="/home/mark.webp" alt="" />
            AI Career Test
          </Link>
          <Link prefetch={false} href="/methodology#data-sources">
            Methodology &amp; attribution
          </Link>
          <Link prefetch={false} href="/privacy">
            Privacy
          </Link>
          <Link prefetch={false} href="/support">
            Support
          </Link>
          <button onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>Cookie choices</button>
          <a href="#matches">
            Back to top <Icon name="ArrowUp" />
          </a>
        </div>
      </footer>
    </div>
  );
}
function Load({ id, plan }: { id: string; plan?: PaidOption }) {
  const [data, setData] = useState<AssessmentResult>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api
      .getAssessment(id)
      .then((r) => {
        if (r.id !== id) throw new Error('Mismatched assessment');
        if (active) setData(r);
      })
      .catch((e: unknown) => {
        if (active)
          setError(
            e instanceof ApiError && e.status === 410
              ? 'This result link has expired'
              : 'Your result is unavailable',
          );
      });
    return () => {
      active = false;
    };
  }, [id]);
  if (data) return <Result data={data} plan={plan} />;
  return (
    <main id="main" className="section">
      <div className="shell prose panel result-state">
        <h1>{error || 'Loading your secure result…'}</h1>
        {error && (
          <>
            <p>Open this result from the original browser or sign in to the account that saved it.</p>
            <div className="test-actions">
              <button className="btn btn-secondary" onClick={() => location.reload()}>
                Try again
              </button>
              <Link className="text-link" href="/workspace?tab=reports">
                Find my reports
              </Link>
              <Link className="text-link" href="/test">
                Take a new test
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
export function ResultView({ id, plan }: { id: string; plan?: PaidOption }) {
  return <Load key={id} id={id} plan={paidOption(plan)} />;
}

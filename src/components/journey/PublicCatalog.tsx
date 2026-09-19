import Link from 'next/link';
import { AccessBadges } from '@/components/AccessBadges';
import { CatalogSearchSelect } from '@/components/journey/CatalogSearchSelect';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TrackedLink } from '@/components/TrackedLink';
import { INTERVIEW_COMPETENCY_OPTIONS, INTERVIEW_ROLE_OPTIONS } from '@/lib/interview-filter-options';
import type { CatalogFilters } from '@/lib/journey-catalog';
import { articlePageSchema, breadcrumbSchema, collectionPageSchema, serializeStructuredData } from '@/lib/structured-data';

type Item = Record<string, unknown>;

type DetailProps = {
  kind: 'career' | 'interview';
  entry: Item;
  sources: Item[];
  reviews?: Item[];
  relations?: Item[];
};

function asText(value: unknown): string { return typeof value === 'string' ? value : ''; }
function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(asText).filter(Boolean);
  if (typeof value !== 'string') return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.map(asText).filter(Boolean) : []; } catch { return value ? [value] : []; }
}
function safeObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== 'string') return {};
  try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
}
function contentList(content: Item, ...keys: string[]): string[] {
  for (const key of keys) { const values = asList(content[key]); if (values.length) return values; }
  return [];
}

function catalogPageHref(kind: 'career' | 'interview', filters: CatalogFilters, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key !== 'page' && value) params.set(key, String(value));
  }
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return `/${kind === 'career' ? 'careers' : 'interview-prep'}${query ? `?${query}` : ''}`;
}

export function PublicCatalogPage({ kind, items, filters = emptyFilters, page = 1, hasNext = false }: { kind: 'career' | 'interview'; items: Item[]; filters?: CatalogFilters; page?: number; hasNext?: boolean }) {
  const career = kind === 'career';
  const base = career ? '/careers' : '/interview-prep';
  const hasActiveFilter = Object.entries(filters).some(([key, value]) => key !== 'page' && String(value || '').trim().length > 0);
  const collectionPath = !hasActiveFilter && page > 1 ? `${base}?page=${page}` : base;
  const collectionSchema = collectionPageSchema({
    name: career ? 'Explore Career Paths' : 'Interview Preparation Library',
    description: career
      ? 'Browse reviewed career paths by career family, skills, work context, and entry considerations.'
      : 'Browse reviewed interview-preparation topics by role, competency, question type, and evidence prompts.',
    path: collectionPath,
    items: items.map((item) => ({
      name: String(item.title),
      description: String(item.summary || ''),
      path: `${base}/${String(item.slug)}`,
    })),
  });
  return <main className="journey-public">
    <script type="application/ld+json">{serializeStructuredData(collectionSchema)}</script>
    <section className="journey-public-hero">
      <div className="shell">
        <p className="eyebrow">Career Journey</p>
        <h1 className="journey-title">{career ? 'Explore Career Paths' : 'Interview Preparation Library'}</h1>
        <p>{career
          ? 'Browse career paths at your own pace. Compare the day-to-day work, common entry paths, transferable skills, and practical considerations for each path.'
          : 'Use these guides to understand what a question may explore, choose evidence from your experience, and prepare an answer structure in your own words.'}</p>
        <form className="journey-filter" role="search" action={career ? '/careers' : '/interview-prep'}>
          <label><span>{career ? 'Search career paths' : 'Search interview topics'}</span><input name="q" maxLength={100} defaultValue={filters.q} placeholder={career ? 'Title, skill, or work interest' : 'Role, competency, or topic'} /></label>
          {career ? <>
            <label><span>Career family</span><input name="family" maxLength={80} defaultValue={filters.family} /></label>
            <label><span>Work context</span><input name="context" maxLength={80} defaultValue={filters.context} /></label>
            <label><span>Entry path</span><input name="entry" maxLength={80} defaultValue={filters.entry} /></label>
          </> : <>
            <CatalogSearchSelect label="Role" name="career" defaultValue={filters.career} options={INTERVIEW_ROLE_OPTIONS} />
            <CatalogSearchSelect label="Competency" name="competency" defaultValue={filters.competency} options={INTERVIEW_COMPETENCY_OPTIONS} />
            <label><span>Question type</span><select name="type" defaultValue={filters.type}><option value="">All types</option><option value="behavioral">Behavioral</option><option value="situational">Situational</option><option value="role-specific">Role-specific</option><option value="self-check">Self-check</option></select></label>
          </>}
          <button className="btn btn-primary" type="submit">Apply filters</button>
        </form>
        <p><Link href={career ? '/careers' : '/interview-prep'}>Clear filters</Link></p>
      </div>
    </section>
    <section className="section"><div className="shell">
      <div className="journey-card-grid">
        {items.map((item) => <article className="journey-card" key={String(item.slug)}>
          <p className="eyebrow">{String(item.group_name || 'Reviewed')}</p>
          <h2>{String(item.title)}</h2>
          <p>{String(item.summary || 'Open this reviewed guide for structured details and sources.')}</p>
          <p>Review date: {String(item.reviewed_at || 'Not available')}</p>
          <Link className="btn btn-secondary" href={`/${career ? 'careers' : 'interview-prep'}/${String(item.slug)}`}>{career ? 'View career details' : 'View preparation guide'}</Link>
        </article>)}
      </div>
      {!items.length && <div className="journey-empty" role="status"><h2>{career ? 'No career paths match these filters. Try removing a filter or searching a broader term.' : 'No preparation guides match these filters. Try a different career, competency, or interview type.'}</h2></div>}
      {(page > 1 || hasNext) && <nav className="journey-pagination" aria-label="Catalog pages">
        {page > 1 ? <Link className="btn btn-secondary" href={catalogPageHref(kind, filters, page - 1)}>Previous page</Link> : <span />}
        <span aria-current="page">Page {page}</span>
        {hasNext ? <Link className="btn btn-secondary" href={catalogPageHref(kind, filters, page + 1)}>Next page</Link> : <span />}
      </nav>}
      <p className="journey-source-note">Content is published only with source, license, and matching-version review records. It may be updated or removed when it no longer meets review requirements.</p>
    </div></section>
  </main>;
}

export function PublicCatalogLoading() {
  return <main className="journey-public">
    <section className="journey-public-hero">
      <div className="shell journey-empty" role="status" aria-live="polite">
        <p className="eyebrow">Career Journey</p>
        <p className="journey-title" aria-hidden="true">Loading reviewed guides</p>
        <p>Please wait while the public catalog is prepared.</p>
      </div>
    </section>
  </main>;
}

export function PublicCatalogDetail({ kind, entry, sources, reviews = [], relations = [] }: DetailProps) {
  const career = kind === 'career';
  const content = safeObject(entry.content_json);
  const slug = String(entry.slug);
  const base = career ? '/careers' : '/interview-prep';
  const summary = String(entry.summary || entry.intent || '');
  const sections = career ? [
    ['Common tasks', contentList(content, 'common_tasks', 'commonTasks', 'tasks')],
    ['Work context', contentList(content, 'work_context', 'workContext')],
    ['Ways people enter this path', contentList(content, 'entry_paths', 'entryPaths')],
    ['Transferable skills', contentList(content, 'transferable_skills', 'transferableSkills')],
    ['Education and preparation note', contentList(content, 'education', 'preparation')],
    ['Things to consider', contentList(content, 'considerations')],
  ] : [
    ['What the interviewer is assessing', [String(entry.intent || '')].filter(Boolean)],
    ['A useful response structure', [String(entry.structure || '')].filter(Boolean)],
    ['Evidence prompts', asList(entry.evidence_prompts_json)],
    ['Common pitfalls', asList(entry.pitfalls_json)],
  ];
  const canonicalPath = `${base}/${slug}`;
  const schema = [
    articlePageSchema({
      headline: String(entry.title),
      description: summary,
      path: canonicalPath,
      datePublished: asText(entry.published_at) || undefined,
      dateModified: asText(entry.reviewed_at) || undefined,
      citations: sources.map((source) => asText(source.source_url)).filter(Boolean),
      ...(career ? { about: { name: String(entry.title), path: canonicalPath } } : {}),
    }),
    breadcrumbSchema([
      { name: career ? 'Careers' : 'Interview Prep', path: base },
      { name: String(entry.title), path: canonicalPath },
    ]),
  ];
  return <main className="journey-public"><ContentAnalytics contentType={career ? 'career' : 'interview'} /><article className="shell journey-detail">
    <script type="application/ld+json">{serializeStructuredData(schema)}</script>
    <nav aria-label="Breadcrumb"><Link href={base}>Back to {career ? 'careers' : 'interview preparation'}</Link></nav>
    <p className="eyebrow">Reviewed public guide</p><h1 className="journey-title">{String(entry.title)}</h1>
    <p className="journey-lead">{summary}</p>
    <AccessBadges free className="journey-detail-access" />
    {sections.map(([heading, values]) => <section key={String(heading)}><h2>{String(heading)}</h2>{(values as string[]).length ? <ul>{(values as string[]).map((value) => <li key={value}>{value}</li>)}</ul> : <p>Review the source notes below for current guidance.</p>}</section>)}
    <section className="journey-context-cta" aria-labelledby="guide-next-step"><h2 id="guide-next-step">{career ? 'Use your result for this career path' : 'Turn this guide into interview practice'}</h2>
      <p>{career ? 'Move from general role research to a decision and application task that uses your own evidence.' : 'Keep reading free, or move this reviewed prompt into a private practice workflow when your access is ready.'}</p>
      {!career && <AccessBadges signIn plan="Resume Direction Pack" className="journey-context-access" />}
      <div className="action-grid">
        {career ? <>
          <article className="contextual-action">
            <AccessBadges free />
            <h3>Check your fit signals</h3>
            <p>Use your own answers to identify themes worth comparing with this path.</p>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: kind, destination: '/test', placement: 'content_detail' }} className="btn btn-secondary" href="/test">Take the free career test</TrackedLink>
          </article>
          <article className="contextual-action">
            <AccessBadges signIn plan="Resume Direction Pack" />
            <h3>Apply for this direction</h3>
            <p>Turn confirmed experience and transferable skills into a private application document.</p>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: kind, destination: '/workspace/resumes/new', placement: 'content_detail' }} className="btn btn-primary" href="/workspace/resumes/new">Build a resume for this direction</TrackedLink>
          </article>
        </> : <>
          {String(entry.interview_type) === 'self-check' ? <article className="contextual-action">
            <h3>Use this after you answer</h3>
            <p>This is an answer-checking guide, not an interview question. Choose a reviewed question first, then use this guide to reflect.</p>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: kind, destination: '/interview-prep', placement: 'content_detail' }} className="btn btn-primary" href="/interview-prep?type=behavioral">Choose a real question</TrackedLink>
          </article> : <article className="contextual-action">
            <h3>Practice this question privately</h3>
            <p>Write an answer from evidence you can personally confirm, then keep your notes private.</p>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: kind, destination: '/workspace/interview-practice/new', placement: 'content_detail' }} className="btn btn-primary" href={`/workspace/interview-practice/new?item=${encodeURIComponent(String(entry.practice_item_id))}&version=${encodeURIComponent(String(entry.version || 1))}`}>Practice privately</TrackedLink>
          </article>}
          <article className="contextual-action">
            <h3>Rehearse a complete interview</h3>
            <p>Move from one reviewed prompt to a private text-based interview flow.</p>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: kind, destination: '/workspace/mock-interviews/new', placement: 'content_detail' }} className="btn btn-secondary" href="/workspace/mock-interviews/new">Start a text mock interview</TrackedLink>
          </article>
        </>}
      </div>
    </section>
    <section><h2>Sources and review</h2>
      <ul className="journey-source-list">{sources.map((source) => <li key={String(source.source_url)}><a href={String(source.source_url)} rel="noreferrer">{String(source.source_title)}</a><br /><span>{String(source.license)} · {String(source.source_date)} · {String(source.region)}</span></li>)}</ul>
      {reviews.map((review) => <p key={`${String(review.reviewed_at)}-${String(review.version)}`}>Version {String(review.version)} approved on {String(review.reviewed_at)}.</p>)}
    </section>
    {relations.length > 0 && <section><h2>Related guides</h2><ul>{relations.map((related) => <li key={String(related.slug)}><Link href={`${base}/${String(related.slug)}`}>{String(related.title)}</Link></li>)}</ul></section>}
  </article></main>;
}

const emptyFilters: CatalogFilters = { q: '', family: '', context: '', entry: '', career: '', competency: '', type: '', page: 1 };

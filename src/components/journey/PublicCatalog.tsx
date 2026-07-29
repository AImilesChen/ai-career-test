import Link from 'next/link';

type Item = Record<string, unknown>;

export function PublicCatalogPage({ kind, items }: { kind: 'career' | 'interview'; items: Item[] }) {
  const career = kind === 'career';
  return <main className="journey-public">
    <section className="journey-public-hero">
      <div className="shell">
        <p className="eyebrow">Career Journey</p>
        <h1>{career ? 'Explore career paths with clear sources' : 'Prepare for interviews with reviewed guidance'}</h1>
        <p>{career ? 'Browse real career profiles by family, skills, work setting, and path. Each profile shows its sources and review status.' : 'Browse reviewed preparation guides by role, competency, and interview type. Practice remains private.'}</p>
        <form className="journey-filter" role="search">
          <label><span>Search</span><input name="q" maxLength={100} placeholder={career ? 'Search careers' : 'Search preparation guides'} /></label>
          <button className="btn btn-primary" type="submit">Search</button>
        </form>
      </div>
    </section>
    <section className="section"><div className="shell">
      <div className="journey-card-grid">
        {items.map((item) => <article className="journey-card" key={String(item.id)}>
          <p className="eyebrow">{String(item.group_name || 'Reviewed')}</p>
          <h2>{String(item.title)}</h2>
          <p>{String(item.summary || 'Open this reviewed guide for structured details and sources.')}</p>
          <Link className="btn btn-secondary" href={`/${career ? 'careers' : 'interview-prep'}/${String(item.slug)}`}>{career ? 'View career details' : 'View preparation guide'}</Link>
        </article>)}
      </div>
      {!items.length && <div className="journey-empty" role="status"><h2>No reviewed entries match these filters</h2><p>Clear filters or try a broader search.</p></div>}
    </div></section>
  </main>;
}

export function PublicCatalogDetail({ kind, entry }: { kind: 'career' | 'interview'; entry: Item }) {
  const content = typeof entry.content_json === 'string' ? safeObject(entry.content_json) : {};
  return <main className="journey-public"><article className="shell journey-detail">
    <nav aria-label="Breadcrumb"><Link href={`/${kind === 'career' ? 'careers' : 'interview-prep'}`}>Back to {kind === 'career' ? 'careers' : 'interview preparation'}</Link></nav>
    <p className="eyebrow">Reviewed public guide</p><h1>{String(entry.title)}</h1>
    <p className="journey-lead">{String(entry.summary || entry.intent || '')}</p>
    <section><h2>{kind === 'career' ? 'What to understand' : 'How to structure your response'}</h2><p>{String(content.overview || entry.structure || 'Use the reviewed prompts and source notes below to prepare.')}</p></section>
    <section><h2>Evidence prompts</h2><p>{String(entry.evidence_prompts_json || content.evidence || 'Connect each point to evidence you can personally confirm.')}</p></section>
    <aside className="journey-source-note"><strong>Source and review record</strong><span>Version {String(entry.version)} · Reviewed {String(entry.reviewed_at)} · Published {String(entry.published_at)}</span></aside>
    {kind === 'interview' && <Link className="btn btn-primary" href={`/workspace/interview-practice/new?item=${String(entry.id)}`}>Practice privately</Link>}
  </article></main>;
}

function safeObject(value: string): Record<string, unknown> { try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' ? parsed : {}; } catch { return {}; } }

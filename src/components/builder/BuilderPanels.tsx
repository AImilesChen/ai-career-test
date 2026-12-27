'use client';
import { useState, useEffect } from 'react';
import { plain, readDraft, type Draft } from '@/lib/builder-model';
import { Icon } from './Shared';

type RequestFn = (body?: object, id?: string, history?: number | '') => Promise<Response>;
export function History({ id, request, restore }: { id: string; request: RequestFn; restore: (draft: Draft) => void }) {
  const [list, setList] = useState<{ version: number; saved: string }[]>();
  const [error, fail] = useState(false);
  const [selected, select] = useState<{ version: number; draft: Draft }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    request(undefined, id, '')
      .then((r) => r.json())
      .then((data) => {
        if (active) setList(data.versions);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [id, request]);
  async function inspect(version: number) {
    setBusy(true);
    fail(false);
    try {
      const r = await request(undefined, id, version);
      select({ version, draft: readDraft((await r.json()).draft) });
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  if (selected)
    return (
      <>
        <h3>Version {selected.version}</h3>
        <pre className="historyText">{plain(selected.draft)}</pre>
        <p>Open this version in the editor. Your saved resume stays unchanged until you save again.</p>
        <button className="btn" onClick={() => restore(selected.draft)}>
          Restore to editor
        </button>
        <button className="btn white" onClick={() => select(undefined)}>
          Back to versions
        </button>
      </>
    );
  return (
    <>
      {error && <p role="alert">Could not open this history. Refresh My resumes to try again.</p>}
      {!list && !error && <p role="status">Loading versions…</p>}
      {list?.length === 0 && <p>No previous versions yet. Save a change to keep your first revision.</p>}
      {!!list?.length && <p>Up to 10 previous versions, available for 30 days from each save.</p>}
      {list?.map((row) => (
        <button disabled={busy} key={row.version} className="choice" onClick={() => inspect(row.version)}>
          <Icon name="doc" />
          <span className="option">
            Version {row.version}
            <small>{new Date(row.saved).toLocaleString()}</small>
          </span>
          <Icon name="right" />
        </button>
      ))}
    </>
  );
}

export function Letter({
  draft,
  job,
  request,
  close,
}: {
  draft: Draft;
  job: string;
  request: RequestFn;
  close: () => void;
}) {
  const facts = [
    ...new Set(
      [...draft.jobs.map((j) => j.lines), draft.projects]
        .flatMap((lines) => lines.split(/\r?\n/))
        .map((t) => t.replace(/^\s*[•*–-]?\s*/, '').trim())
        .filter((t) => t.length > 0 && t.length <= 1500),
    ),
  ];
  const [role, setRole] = useState(draft.role.slice(0, 100));
  const [company, setCompany] = useState('');
  const [posting, setPosting] = useState(job);
  const [picked, setPicked] = useState<string[]>([]);
  const [project, setProject] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  async function create() {
    if (busy) return;
    setBusy(true);
    fail(false);
    try {
      const r = await request({
        action: 'letter',
        id: key,
        role: role.trim(),
        company: company.trim(),
        job: posting.trim(),
        facts: picked,
        confirm: true,
      });
      setProject((await r.json()).id);
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  if (project)
    return (
      <>
        <p>Your draft is ready. Review each paragraph before exporting.</p>
        <a
          className="btn"
          target="_blank"
          rel="noopener noreferrer"
          href={'/workspace/cover-letters/' + encodeURIComponent(project)}
        >
          Review cover letter <Icon name="up" />
        </a>
        <button className="btn white" onClick={close}>
          Back to resume
        </button>
      </>
    );
  if (facts.length < 2)
    return (
      <>
        <p>Add two different achievements in Work experience or Projects. Put each on a separate line.</p>
        <button className="btn" onClick={close}>
          Back to resume
        </button>
      </>
    );
  return (
    <div
      onChange={() => {
        setKey(crypto.randomUUID());
        fail(false);
      }}
      inert={busy}
    >
      <div className="letterFields">
        <label className="field">
          Target role
          <input value={role} onChange={(e) => setRole(e.target.value)} maxLength={100} placeholder="Data Analyst" />
        </label>
        <label className="field">
          Company (optional)
          <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={100} />
        </label>
        <label className="field full">
          Job description
          <textarea
            value={posting}
            maxLength={12000}
            rows={5}
            onChange={(e) => setPosting(e.target.value)}
            placeholder="Paste the job responsibilities here"
          />
        </label>
      </div>
      <h3>Choose 2 or 3 facts you can confirm</h3>
      {facts.map((fact, i) => (
        <label key={i} className="linepick">
          <input
            type="checkbox"
            checked={picked.includes(fact)}
            disabled={picked.length === 3 && !picked.includes(fact)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, fact] : picked.filter((x) => x !== fact))}
          />
          {fact}
        </label>
      ))}
      <p>
        The job, selected facts and letter will be saved separately in your workspace for 30 days. No AI edits are used.
      </p>
      {error && (
        <p role="alert" className="error">
          Could not create a letter. Check your access or try again.
        </p>
      )}
      <button className="btn" disabled={busy || picked.length < 2 || !role.trim() || !posting.trim()} onClick={create}>
        {busy ? 'Creating…' : 'Confirm facts and create letter'}
      </button>
    </div>
  );
}

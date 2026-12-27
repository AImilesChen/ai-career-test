import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession, type Session } from './session';

vi.mock('./env', () => ({ env: vi.fn() }));
vi.mock('./session', async () => {
  const actual = await vi.importActual<typeof import('./session')>('./session');
  return { ...actual, getSession: vi.fn() };
});

import { env } from './env';
import { claimAnonymousResumeResources, consumeResumeScanAllowance, createExport, createScan, getScan, getExportStatus, releaseResumeScanAllowance, rescanVersion, withResumeScanAllowance } from './resume';

type Ledger = {
  subject_key: string;
  anonymous_scans_used: number;
  role_slots_used: number;
  ats_scans_used: number;
  tailoring_used: number;
  rescans_used: number;
  exports_used: number;
  entitlement_status: 'none' | 'active';
};

function fakeDb(initial: Ledger, failCompensation = false, failUsageRead = false) {
  const row = { ...initial };
  return {
    row,
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async run() {
              if (sql.startsWith('INSERT INTO resume_usage_ledger')) return { meta: { changes: 0 } };
              const increment = sql.match(/SET (anonymous_scans_used|ats_scans_used) = \1 \+ 1/);
              if (increment) {
                const field = increment[1] as 'anonymous_scans_used' | 'ats_scans_used';
                const limit = Number(values[2]);
                const entitled = !sql.includes("entitlement_status = 'active'") || row.entitlement_status === 'active';
                if (row[field] < limit && entitled) {
                  row[field] += 1;
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              }
              const decrement = sql.match(/SET (anonymous_scans_used|ats_scans_used) = \1 - 1/);
              if (decrement) {
                if (failCompensation) throw new Error('compensation unavailable');
                const field = decrement[1] as 'anonymous_scans_used' | 'ats_scans_used';
                if (row[field] <= 0) return { meta: { changes: 0 } };
                row[field] -= 1;
                return { meta: { changes: 1 } };
              }
              throw new Error(`Unexpected run SQL: ${sql}`);
            },
            async first() {
              if (sql.startsWith('SELECT entitlement_status')) return { entitlement_status: row.entitlement_status };
              if (sql.startsWith('SELECT * FROM resume_usage_ledger')) {
                if (failUsageRead && (row.anonymous_scans_used > 0 || row.ats_scans_used > 0)) throw new Error('usage read unavailable');
                return { ...row };
              }
              if (sql.startsWith('SELECT user_id FROM sessions')) return null;
              throw new Error(`Unexpected first SQL: ${sql}`);
            },
            async all() { return { results: [] }; },
          };
        },
      };
    },
    async batch() { return []; },
  };
}

const session: Session = {
  id: 'session-1', userId: null, email: null, name: null, picture: null,
  csrfToken: 'csrf', createdAt: 1, expiresAt: 2,
};

function ledger(entitlement_status: Ledger['entitlement_status']): Ledger {
  return {
    subject_key: 'session:session-1', anonymous_scans_used: 0, role_slots_used: 0, ats_scans_used: 0,
    tailoring_used: 0, rescans_used: 0, exports_used: 0, entitlement_status,
  };
}

const sqlValue = (value: unknown) => value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;

class ClaimSqliteStatement {
  private values: unknown[] = [];
  constructor(private file: string, readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  private bound(): string {
    let index = 0;
    const sql = this.sql.replace(/\?/g, () => sqlValue(this.values[index++]));
    if (index !== this.values.length) throw new Error(`SQL bind mismatch: ${index} placeholders, ${this.values.length} values`);
    return sql;
  }
  async all<T = Record<string, unknown>>() {
    const output = execFileSync('sqlite3', ['-json', this.file, this.bound()], { encoding: 'utf8' }).trim();
    return { results: (output ? JSON.parse(output) : []) as T[] };
  }
  async first<T = Record<string, unknown>>() {
    const result = await this.all<T>();
    return result.results[0] || null;
  }
  async run() {
    const output = execFileSync('sqlite3', ['-json', this.file, `${this.bound()}; SELECT changes() AS changes;`], { encoding: 'utf8' }).trim();
    const rows = output ? JSON.parse(output) : [];
    return { meta: { changes: Number(rows.at(-1)?.changes || 0) } };
  }
}

class ClaimSqliteDb {
  constructor(readonly file: string) {}
  prepare(sql: string) { return new ClaimSqliteStatement(this.file, sql); }
  async batch(statements: unknown[]) {
    const results = [];
    for (const statement of statements as ClaimSqliteStatement[]) results.push(await statement.run());
    return results;
  }
  query<T = Record<string, unknown>>(sql: string): T[] {
    const output = execFileSync('sqlite3', ['-json', this.file, sql], { encoding: 'utf8' }).trim();
    return output ? JSON.parse(output) : [];
  }
}

function claimDb(seedSql: string): { DB: ClaimSqliteDb; cleanup: () => void } {
  const dir = mkdtempSync(path.join(tmpdir(), 'resume-claim-'));
  const file = path.join(dir, 'claim.sqlite');
  execFileSync('sqlite3', [file, `
    CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id TEXT, expires_at INTEGER NOT NULL);
    CREATE TABLE resume_documents(id TEXT PRIMARY KEY, owner_session_id TEXT, owner_user_id TEXT, status TEXT, parsed_text TEXT, sha256 TEXT, updated_at TEXT);
    CREATE TABLE analyses(id TEXT PRIMARY KEY, document_id TEXT, owner_session_id TEXT, owner_user_id TEXT, status TEXT, diagnostic_json TEXT, rules_version TEXT, source_checksum TEXT, requires_pack INTEGER, delete_at TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE versions(id TEXT PRIMARY KEY, analysis_id TEXT, content_text TEXT, status TEXT, updated_at TEXT);
    CREATE TABLE job_descriptions(id TEXT PRIMARY KEY, scan_id TEXT, encrypted_text TEXT, normalized_hash TEXT, requirements_json TEXT, delete_at TEXT, created_at TEXT);
    CREATE TABLE evidence_mappings(id TEXT PRIMARY KEY, analysis_id TEXT, jd_requirement_id TEXT, resume_span_ids TEXT, state TEXT, rationale TEXT, created_at TEXT);
    CREATE TABLE orders(id TEXT PRIMARY KEY, plan TEXT, session_id TEXT, user_id TEXT, entitlement TEXT, updated_at TEXT);
    CREATE TABLE resume_usage_ledger(subject_key TEXT PRIMARY KEY, anonymous_scans_used INTEGER NOT NULL DEFAULT 0, role_slots_used INTEGER NOT NULL DEFAULT 0, tailoring_used INTEGER NOT NULL DEFAULT 0, rescans_used INTEGER NOT NULL DEFAULT 0, exports_used INTEGER NOT NULL DEFAULT 0, entitlement_status TEXT NOT NULL DEFAULT 'none', updated_at TEXT NOT NULL, ats_scans_used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE resume_idempotency_keys(scope TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, status INTEGER, response_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, lease_token TEXT, PRIMARY KEY(scope, key));
    INSERT INTO sessions VALUES ('session-1', NULL, 2000000000);
    INSERT INTO resume_usage_ledger VALUES ('session:session-1', 1, 0, 0, 0, 0, 'none', '2026-07-23T11:50:00.000Z', 0);
    ${seedSql}
    ALTER TABLE resume_usage_ledger ADD COLUMN scan_cap INTEGER DEFAULT 4;
    ALTER TABLE resume_usage_ledger ADD COLUMN access_hold INTEGER NOT NULL DEFAULT 0;
  `]);
  return { DB: new ClaimSqliteDb(file), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function exportDb(): {
  DB: ClaimSqliteDb;
  bucket: { put(key: string, value: Uint8Array): Promise<void>; get(key: string): Promise<{ body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer> } | null>; delete(key: string): Promise<void> };
  controls: { failPut: boolean; puts: number; deletes: number };
  cleanup: () => void;
} {
  const dir = mkdtempSync(path.join(tmpdir(), 'resume-export-'));
  const file = path.join(dir, 'export.sqlite');
  execFileSync('sqlite3', [file, `
    CREATE TABLE analyses(id TEXT PRIMARY KEY, owner_session_id TEXT, owner_user_id TEXT, status TEXT NOT NULL);
    CREATE TABLE versions(id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL, content_text TEXT NOT NULL, content_hash TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT);
    CREATE TABLE exports(id TEXT PRIMARY KEY, version_id TEXT NOT NULL, analysis_id TEXT NOT NULL, r2_key TEXT NOT NULL, template TEXT NOT NULL, format TEXT NOT NULL, content_hash TEXT NOT NULL, status TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE resume_usage_ledger(subject_key TEXT PRIMARY KEY, anonymous_scans_used INTEGER NOT NULL DEFAULT 0, role_slots_used INTEGER NOT NULL DEFAULT 0, tailoring_used INTEGER NOT NULL DEFAULT 0, rescans_used INTEGER NOT NULL DEFAULT 0, exports_used INTEGER NOT NULL DEFAULT 0, entitlement_status TEXT NOT NULL DEFAULT 'none', updated_at TEXT NOT NULL, ats_scans_used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE resume_idempotency_keys(scope TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, status INTEGER, response_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, lease_token TEXT, PRIMARY KEY(scope, key));
    CREATE TABLE resume_object_deletions(r2_key TEXT PRIMARY KEY, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO analyses VALUES ('scan-1', 'session-1', NULL, 'version_ready');
    INSERT INTO versions VALUES ('version-1', 'scan-1', 'Ada Lovelace\nExperience\nBuilt reliable systems.', 'hash-1', 'version_ready', '2026-07-23T11:50:00.000Z');
    INSERT INTO resume_usage_ledger VALUES ('session:session-1', 0, 0, 0, 0, 0, 'active', '2026-07-23T11:50:00.000Z', 0);
    ALTER TABLE resume_usage_ledger ADD COLUMN export_cap INTEGER DEFAULT 5;
    ALTER TABLE resume_usage_ledger ADD COLUMN scan_cap INTEGER DEFAULT 4;
    ALTER TABLE resume_usage_ledger ADD COLUMN access_hold INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE resume_usage_ledger ADD COLUMN tailor_cap INTEGER DEFAULT 3;
  `]);
  const objects = new Map<string, Uint8Array>();
  const database = new ClaimSqliteDb(file);
  const controls = { failPut: false, puts: 0, deletes: 0 };
  const bucket = {
    async put(key: string, value: Uint8Array) {
      controls.puts += 1;
      if (controls.failPut) throw new Error('storage unavailable');
      objects.set(key, value);
    },
    async get(key: string) {
      const value = objects.get(key);
      if (!value) return null;
      return { body: new ReadableStream(), arrayBuffer: async () => value.slice().buffer };
    },
    async delete(key: string) { controls.deletes += 1; objects.delete(key); },
  };
  return { DB: database, bucket, controls, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

describe('resume scan allowance rollback', () => {
  beforeEach(() => {
    vi.mocked(env).mockReset();
    vi.mocked(getSession).mockReset();
  });

  const exportRequest = (key: string, reversed = false) => new Request('https://aicareertest.work/v1/resume/versions/version-1/exports', {
    method: 'POST',
    headers: { origin: 'https://aicareertest.work', 'sec-fetch-site': 'same-origin', 'Idempotency-Key': key, 'content-type': 'application/json' },
    body: reversed ? '{"format":"docx","template":"modern"}' : JSON.stringify({ template: 'modern', format: 'docx' }),
  });
  const exportStatusRequest = (key: string) => new Request('https://aicareertest.work/v1/resume/versions/version-1/exports?template=modern&format=docx', {
    headers: { 'Idempotency-Key': key },
  });

  it('charges exactly once only after export storage succeeds and replays the same authorized handle', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);

      const first = await createExport(exportRequest('export-success-123'), 'version-1');
      const replay = await createExport(exportRequest('export-success-123'), 'version-1');

      expect(replay).toEqual(first);
      expect(fixture.controls.puts).toBe(1);
      expect(fixture.DB.query<{ exports_used: number }>('SELECT exports_used FROM resume_usage_ledger')[0].exports_used).toBe(1);
      expect(fixture.DB.query<{ count: number }>('SELECT COUNT(*) AS count FROM exports')[0].count).toBe(1);
      expect(fixture.DB.query<{ response_json: string }>('SELECT response_json FROM resume_idempotency_keys')[0].response_json).toContain(String(first.id));
    } finally {
      fixture.cleanup();
    }
  });

  it('recovers the completed file and quota result by the same idempotency key', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const created = await createExport(exportRequest('export-status-ready-123', true), 'version-1');
      const status = await getExportStatus(exportStatusRequest('export-status-ready-123'), 'version-1');
      expect(status).toMatchObject({ requestId: 'export-status-ready-123', state: 'ready', fileGenerated: true, quotaDeducted: true, retryAllowed: false });
      expect(status.result).toMatchObject({ id: created.id, status: 'ready' });
    } finally {
      fixture.cleanup();
    }
  });

  it('confirms an unstarted or fully rolled-back request is safe to retry without a quota deduction', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const status = await getExportStatus(exportStatusRequest('export-status-missing-123'), 'version-1');
      expect(status).toMatchObject({ requestId: 'export-status-missing-123', state: 'retryable', fileGenerated: false, quotaDeducted: false, retryAllowed: true });
      expect(fixture.DB.query('SELECT exports_used FROM resume_usage_ledger')).toEqual([{ exports_used: 0 }]);
    } finally {
      fixture.cleanup();
    }
  });

  it('does not advertise an expired completed export as ready or safely retryable', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const created = await createExport(exportRequest('export-status-expired-123'), 'version-1');
      await fixture.DB.prepare('UPDATE exports SET expires_at = ? WHERE id = ?').bind('2020-01-01T00:00:00.000Z', created.id).run();
      const status = await getExportStatus(exportStatusRequest('export-status-expired-123'), 'version-1');
      expect(status).toMatchObject({
        requestId: 'export-status-expired-123', state: 'needs_support', fileGenerated: true,
        quotaDeducted: true, retryAllowed: false, errorCode: 'export_expired',
      });
    } finally { fixture.cleanup(); }
  });

  it('keeps a cleaned expired export non-retryable after its durable row and object are removed', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const created = await createExport(exportRequest('export-status-cleaned-expired-123'), 'version-1');
      const [{ r2_key: r2Key }] = fixture.DB.query<{ r2_key: string }>(`SELECT r2_key FROM exports WHERE id = '${created.id}'`);
      const [{ response_json: responseJson }] = fixture.DB.query<{ response_json: string }>('SELECT response_json FROM resume_idempotency_keys');
      const completedResponse = JSON.parse(responseJson) as Record<string, unknown>;
      completedResponse.expiresAt = '2020-01-01T00:00:00.000Z';
      await fixture.DB.prepare('UPDATE resume_idempotency_keys SET response_json = ?').bind(JSON.stringify(completedResponse)).run();
      await fixture.bucket.delete(r2Key);
      await fixture.DB.prepare('DELETE FROM exports WHERE id = ?').bind(created.id).run();

      const status = await getExportStatus(exportStatusRequest('export-status-cleaned-expired-123'), 'version-1');
      expect(status).toMatchObject({
        requestId: 'export-status-cleaned-expired-123', state: 'needs_support', fileGenerated: false,
        quotaDeducted: true, retryAllowed: false, errorCode: 'export_expired',
      });
    } finally {
      fixture.cleanup();
    }
  });

  it('does not charge or strand an idempotency claim when storage fails, then allows the exact retry', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      fixture.controls.failPut = true;

      await expect(createExport(exportRequest('export-retry-123'), 'version-1')).rejects.toMatchObject({ code: 'export_storage_failed' });
      expect(fixture.DB.query<{ exports_used: number }>('SELECT exports_used FROM resume_usage_ledger')[0].exports_used).toBe(0);
      expect(fixture.DB.query<{ count: number }>('SELECT COUNT(*) AS count FROM exports')[0].count).toBe(0);
      expect(fixture.DB.query<{ count: number }>('SELECT COUNT(*) AS count FROM resume_idempotency_keys')[0].count).toBe(0);

      fixture.controls.failPut = false;
      const recovered = await createExport(exportRequest('export-retry-123'), 'version-1');
      expect(recovered.status).toBe('ready');
      expect(fixture.DB.query<{ exports_used: number }>('SELECT exports_used FROM resume_usage_ledger')[0].exports_used).toBe(1);
      expect(fixture.DB.query<{ count: number }>('SELECT COUNT(*) AS count FROM exports')[0].count).toBe(1);
    } finally {
      fixture.cleanup();
    }
  });

  it('fences cleanup before queuing deletion when an uncertain storage write cannot be removed', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      fixture.bucket.put = async () => { fixture.controls.puts += 1; throw new Error('put response unavailable'); };
      fixture.bucket.delete = async () => { fixture.controls.deletes += 1; throw new Error('delete unavailable'); };

      await expect(createExport(exportRequest('export-storage-cleanup-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'export_storage_cleanup_uncertain', preserveIdempotency: true });
      expect(fixture.DB.query('SELECT status FROM resume_idempotency_keys')).toEqual([{ status: 520 }]);
      expect(fixture.DB.query('SELECT status FROM resume_object_deletions')).toEqual([{ status: 'queued' }]);
      await expect(createExport(exportRequest('export-storage-cleanup-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'idempotency_resolution_required' });
    } finally {
      fixture.cleanup();
    }
  });

  it('does not delete a deterministic object after losing its lease during storage', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      fixture.bucket.put = async () => {
        fixture.controls.puts += 1;
        await fixture.DB.prepare("UPDATE resume_idempotency_keys SET lease_token = 'replacement-lease' WHERE response_json IS NULL").run();
        throw new Error('stale put response');
      };

      await expect(createExport(exportRequest('export-storage-superseded-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'idempotency_lease_lost' });
      expect(fixture.controls.deletes).toBe(0);
      expect(fixture.DB.query('SELECT lease_token FROM resume_idempotency_keys')).toEqual([{ lease_token: 'replacement-lease' }]);
    } finally {
      fixture.cleanup();
    }
  });

  it('recovers the committed export when the finalization response is transport-ambiguous', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const batch = fixture.DB.batch.bind(fixture.DB);
      let batches = 0;
      fixture.DB.batch = async (statements: unknown[]) => {
        const result = await batch(statements);
        if (++batches === 1) throw new Error('response lost after commit');
        return result;
      };

      const recovered = await createExport(exportRequest('export-ambiguous-commit-123'), 'version-1');

      expect(recovered.status).toBe('ready');
      expect(fixture.controls.puts).toBe(1);
      expect(fixture.controls.deletes).toBe(0);
      expect(fixture.DB.query('SELECT exports_used FROM resume_usage_ledger')).toEqual([{ exports_used: 1 }]);
      expect(fixture.DB.query('SELECT status, response_json IS NOT NULL AS finalized FROM resume_idempotency_keys')).toEqual([{ status: 200, finalized: 1 }]);
    } finally {
      fixture.cleanup();
    }
  });

  it('fences an export whose finalization and compensation outcomes cannot be confirmed', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      fixture.DB.batch = async () => { throw new Error('database response unavailable'); };

      await expect(createExport(exportRequest('export-ambiguous-fence-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'export_finalization_uncertain', preserveIdempotency: true });
      expect(fixture.DB.query('SELECT status, response_json FROM resume_idempotency_keys')).toEqual([{ status: 520, response_json: null }]);
      await expect(createExport(exportRequest('export-ambiguous-fence-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'idempotency_resolution_required' });
      expect(fixture.controls.puts).toBe(1);
      expect(fixture.controls.deletes).toBe(0);
    } finally {
      fixture.cleanup();
    }
  });

  it('does not let a superseded executor delete the replacement request object', async () => {
    const fixture = exportDb();
    try {
      vi.mocked(getSession).mockResolvedValue(session);
      vi.mocked(env).mockReturnValue({ DB: fixture.DB, RESUME_BUCKET: fixture.bucket, BASE_URL: 'https://aicareertest.work' } as never);
      const batch = fixture.DB.batch.bind(fixture.DB);
      let stolen = false;
      fixture.DB.batch = async (statements: unknown[]) => {
        if (!stolen) {
          stolen = true;
          await fixture.DB.prepare("UPDATE resume_idempotency_keys SET lease_token = 'replacement-lease' WHERE response_json IS NULL").run();
        }
        return batch(statements);
      };

      await expect(createExport(exportRequest('export-superseded-123'), 'version-1'))
        .rejects.toMatchObject({ code: 'idempotency_lease_lost' });
      expect(fixture.controls.puts).toBe(1);
      expect(fixture.controls.deletes).toBe(0);
      expect(fixture.DB.query('SELECT exports_used FROM resume_usage_ledger')).toEqual([{ exports_used: 0 }]);
      expect(fixture.DB.query('SELECT COUNT(*) AS count FROM exports')).toEqual([{ count: 0 }]);
      expect(fixture.DB.query('SELECT lease_token FROM resume_idempotency_keys')).toEqual([{ lease_token: 'replacement-lease' }]);
    } finally {
      fixture.cleanup();
    }
  });

  it.each([
    ['anonymous', 'none', false, 'anonymous_scans_used'],
    ['paid Pack', 'active', true, 'ats_scans_used'],
  ] as const)('restores the correct %s counter after downstream persistence fails', async (_name, entitlement, paid, field) => {
    const DB = fakeDb(ledger(entitlement));
    vi.mocked(env).mockReturnValue({ DB } as never);

    const persistenceFailure = new Error('analysis batch rejected');
    await expect(withResumeScanAllowance(session, async (allocation) => {
      expect(allocation.paid).toBe(paid);
      expect(DB.row[field]).toBe(1);
      throw persistenceFailure;
    })).rejects.toBe(persistenceFailure);

    expect(DB.row[field]).toBe(0);
    expect(DB.row[field === 'ats_scans_used' ? 'anonymous_scans_used' : 'ats_scans_used']).toBe(0);
  });

  it('preserves the triggering persistence error when compensation also fails', async () => {
    const DB = fakeDb(ledger('none'), true);
    vi.mocked(env).mockReturnValue({ DB } as never);
    const persistenceFailure = new Error('analysis batch rejected');

    await expect(withResumeScanAllowance(session, async () => { throw persistenceFailure; }))
      .rejects.toBe(persistenceFailure);
    expect(persistenceFailure).toMatchObject({ quotaCompensationFailed: true });
  });

  it('does not silently accept a zero-row compensation', async () => {
    const DB = fakeDb(ledger('none'));
    vi.mocked(env).mockReturnValue({ DB } as never);
    const persistenceFailure = new Error('analysis batch rejected');

    await expect(withResumeScanAllowance(session, async () => {
      DB.row.anonymous_scans_used = 0;
      throw persistenceFailure;
    })).rejects.toBe(persistenceFailure);

    expect(persistenceFailure).toMatchObject({ quotaCompensationFailed: true });
  });

  it('never compensates against a claimed user ledger because that could erase pre-existing usage', async () => {
    let userScans = 1;
    const DB = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async run() {
                if (!sql.startsWith('UPDATE resume_usage_ledger')) throw new Error(`Unexpected run SQL: ${sql}`);
                const subjectKey = String(values[1]);
                if (subjectKey === 'user:user-1' && userScans > 0) {
                  userScans -= 1;
                  return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
              },
              async first() {
                if (sql.startsWith('SELECT user_id FROM sessions')) return { user_id: 'user-1' };
                throw new Error(`Unexpected first SQL: ${sql}`);
              },
              async all() { return { results: [] }; },
            };
          },
        };
      },
      async batch() { return []; },
    };
    vi.mocked(env).mockReturnValue({ DB } as never);

    await expect(releaseResumeScanAllowance({ paid: false, subjectKey: 'session:session-1' }))
      .rejects.toMatchObject({ code: 'quota_compensation_failed' });
    expect(userScans).toBe(1);
  });

  it('restores the exact debit when the post-debit usage read fails', async () => {
    const DB = fakeDb(ledger('none'), false, true);
    vi.mocked(env).mockReturnValue({ DB } as never);

    await expect(withResumeScanAllowance(session, async () => 'unreachable'))
      .rejects.toThrow('usage read unavailable');
    expect(DB.row.anonymous_scans_used).toBe(0);
  });

  it('checks source ownership, expiry and holds separately from reading a historical scan', async () => {
    const { DB, cleanup } = claimDb(`
      ALTER TABLE resume_documents ADD COLUMN delete_at TEXT;
      UPDATE resume_usage_ledger SET entitlement_status='active', ats_scans_used=2;
      INSERT INTO resume_documents VALUES ('doc','session-1',NULL,'parsed','Built dashboards.','hash','2026-01-01','2099-01-01');
      INSERT INTO analyses VALUES ('scan','doc','session-1',NULL,'jd_mapped_result','{"score":60}','v2.2-deterministic','hash',1,'2099-01-01','2026-01-01','2026-01-01');
      INSERT INTO job_descriptions VALUES ('job','scan','SQL required','hash','[]','2099-01-01','2026-01-01');
    `);
    const read = (part:string) => getScan(new Request('https://example.com/v1/resume/scans/scan?source='+part),'scan');
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      vi.mocked(getSession).mockResolvedValue(session);
      const initial = DB.query('SELECT * FROM resume_usage_ledger');
      expect(await read('resume')).toEqual({id:'scan',text:'Built dashboards.'});
      expect(await read('job')).toEqual({id:'scan',text:'SQL required'});
      await expect(read('review')).resolves.toMatchObject({id:'scan',notes:[]});
      await expect(read('unknown')).rejects.toMatchObject({code:'source_unavailable'});
      vi.mocked(getSession).mockResolvedValue({...session,id:'another'});
      await expect(read('job')).rejects.toMatchObject({code:'forbidden'});
      vi.mocked(getSession).mockResolvedValue(session);
      DB.query("UPDATE resume_documents SET owner_session_id='another'");
      await expect(read('review')).rejects.toMatchObject({code:'source_unavailable'});
      await expect(read('resume')).rejects.toMatchObject({code:'source_unavailable'});
      DB.query("UPDATE resume_documents SET owner_session_id='session-1',delete_at='2000-01-01'");
      await expect(read('review')).rejects.toMatchObject({code:'source_unavailable'});
      await expect(read('resume')).rejects.toMatchObject({code:'source_unavailable'});
      expect(DB.query('SELECT * FROM resume_usage_ledger')).toEqual(initial);
      DB.query("UPDATE resume_usage_ledger SET access_hold=1");
      await expect(read('job')).rejects.toMatchObject({code:'entitlement_revoked'});
      DB.query("UPDATE resume_usage_ledger SET access_hold=0");
      DB.query("UPDATE analyses SET delete_at='2000-01-01'");
      await expect(read('job')).rejects.toMatchObject({code:'source_unavailable'});
      DB.query("UPDATE analyses SET status='deleted'");
      await expect(read('job')).rejects.toMatchObject({code:'deleted'});
    } finally {cleanup()}
  });

  it('keeps an existing paid analysis, historical limits and saved evidence unchanged across a new v4 scan and replay',async()=>{
    const {DB,cleanup}=claimDb(`


      ALTER TABLE resume_usage_ledger ADD COLUMN tailor_cap INTEGER DEFAULT 4;
      ALTER TABLE resume_usage_ledger ADD COLUMN export_cap INTEGER DEFAULT 9;
      UPDATE sessions SET user_id='member';
      UPDATE resume_usage_ledger SET subject_key='user:member',entitlement_status='active',ats_scans_used=2,tailoring_used=1,exports_used=2;
      INSERT INTO resume_documents VALUES ('doc','session-1','member','parsed','Work Experience'||char(10)||'Built dashboards using Power BI.','checksum','2026-07-01');
      INSERT INTO analyses VALUES ('prior','doc','session-1','member','jd_mapped_result','{"score":61,"requirements":[{"id":"req-1","term":"power"}]}','v2.2-deterministic','checksum',1,'2099-01-01','2026-07-01','2026-07-01');
      INSERT INTO evidence_mappings VALUES ('ev1','prior','req-1','["span-2"]','supported','historical','2026-07-01');
      INSERT INTO orders VALUES ('original','resume','session-1','member','active','2026-07-01');
    `);
    const req=()=>new Request('https://example.com/api/resume/scans',{method:'POST',headers:{origin:'https://example.com','sec-fetch-site':'same-origin','content-type':'application/json','idempotency-key':'upgrade-ats-123'},body:JSON.stringify({documentId:'doc',jobDescription:'Required: Power BI. Preferred: SQL.'})});
    const snapshot=()=>[DB.query("SELECT * FROM analyses WHERE id='prior'"),DB.query("SELECT * FROM evidence_mappings WHERE analysis_id='prior'"),DB.query('SELECT * FROM orders')];
    try{
      vi.mocked(env).mockReturnValue({DB,BASE_URL:'https://example.com'} as never);
      vi.mocked(getSession).mockResolvedValue({...session,userId:'member'});
      DB.query("UPDATE resume_usage_ledger SET scan_cap=7");
      const before=snapshot();
      const old=await getScan(req(),'prior');
      expect(old.diagnostic).toEqual({score:61,requirements:[{id:'req-1',term:'power'}]});
      expect(old.evidence).toMatchObject([{resumeSpanIds:['span-2'],rationale:'historical'}]);
      expect(old.usage).toMatchObject({atsScans:{used:2,limit:7},tailoring:{used:1,limit:4},exports:{used:2,limit:9}});
      const first=await createScan(req());
      expect(await createScan(req())).toEqual(first);
      expect(first.diagnostic).toMatchObject({rulesVersion:'ats-d-v4.0',requirements:[{term:'power bi'},{term:'sql'}]});
      expect((await getScan(req(),'prior')).usage).toMatchObject({atsScans:{used:3,limit:7},tailoring:{used:1,limit:4},exports:{used:2,limit:9}});
      expect(snapshot()).toEqual(before);
      vi.mocked(getSession).mockResolvedValue({...session,userId:'other'});
      await expect(getScan(req(),'prior')).rejects.toMatchObject({code:'forbidden'});
    } finally {cleanup()}
  });
  it.each(["entitlement_status='revoked'","access_hold=1"])('never reopens an inactive or held paid scan (%s)',async(change)=>{
    const {DB,cleanup}=claimDb(`

    UPDATE resume_usage_ledger SET entitlement_status='active',ats_scans_used=2;

    INSERT INTO analyses VALUES ('prior','doc','session-1',NULL,'no_jd_result','{"score":51}','v2.2-deterministic','checksum',1,'2099-01-01','2026-07-01','2026-07-01');`);
    try{
     vi.mocked(env).mockReturnValue({DB} as never);vi.mocked(getSession).mockResolvedValue(session);
     DB.query(`UPDATE resume_usage_ledger SET ${change}`);
     const before=DB.query('SELECT * FROM resume_usage_ledger');
     await expect(getScan(new Request('https://example.com/'),'prior')).rejects.toMatchObject({code:'entitlement_revoked'});
     expect(DB.query('SELECT * FROM resume_usage_ledger')).toEqual(before);
    }finally{cleanup()}
  });

  it('atomically finalizes scan persistence so the exact key replays one analysis and one debit', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb(`
      UPDATE resume_usage_ledger SET anonymous_scans_used = 0;
      INSERT INTO resume_documents VALUES ('doc-1','session-1',NULL,'parsed','Built reliable APIs and led platform delivery.','sha-doc','2026-07-23T11:00:00.000Z');
    `);
    const request = () => new Request('https://example.com/api/resume/scans', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://example.com', 'sec-fetch-site': 'same-origin', 'idempotency-key': 'same-key-123' },
      body: JSON.stringify({ documentId: 'doc-1' }),
    });
    try {
      vi.mocked(env).mockReturnValue({ DB, BASE_URL: 'https://example.com' } as never);
      vi.mocked(getSession).mockResolvedValue(session);
      const first = await createScan(request());
      const replay = await createScan(request());

      expect(replay).toEqual(first);
      expect(DB.query('SELECT COUNT(*) AS count FROM analyses')).toEqual([{ count: 1 }]);
      expect(DB.query('SELECT anonymous_scans_used FROM resume_usage_ledger')).toEqual([{ anonymous_scans_used: 1 }]);
      expect(DB.query('SELECT status, response_json IS NOT NULL AS finalized FROM resume_idempotency_keys')).toEqual([{ status: 200, finalized: 1 }]);
    } finally {
      cleanup();
    }
  });

  it('atomically marks a quota reservation and reuses it after stale lease recovery', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb("UPDATE resume_usage_ledger SET anonymous_scans_used = 0; INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',NULL,NULL,'2026-07-23T11:50:00.000Z','2026-07-23T11:50:00.000Z','lease-1');");
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      const oldAllocation = await consumeResumeScanAllowance(session, { scope: 'session:session-1:scan', key: 'key-1', requestHash: 'hash', leaseToken: 'lease-1' });
      expect(DB.query('SELECT status FROM resume_idempotency_keys')).toEqual([{ status: 102 }]);
      expect(DB.query('SELECT anonymous_scans_used FROM resume_usage_ledger')).toEqual([{ anonymous_scans_used: 1 }]);

      execFileSync('sqlite3', [DB.file, "UPDATE resume_idempotency_keys SET lease_token = 'lease-2';"]);
      await consumeResumeScanAllowance(session, { scope: 'session:session-1:scan', key: 'key-1', requestHash: 'hash', leaseToken: 'lease-2' });
      await expect(releaseResumeScanAllowance(oldAllocation)).rejects.toMatchObject({ code: 'quota_compensation_lease_lost' });
      expect(DB.query('SELECT lease_token, status FROM resume_idempotency_keys')).toEqual([{ lease_token: 'lease-2', status: 102 }]);
      expect(DB.query('SELECT anonymous_scans_used FROM resume_usage_ledger')).toEqual([{ anonymous_scans_used: 1 }]);
    } finally {
      cleanup();
    }
  });

  it('reuses a lease-fenced rescan debit after a crash, recovery, and replay', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb(`
      UPDATE resume_usage_ledger SET anonymous_scans_used=0, ats_scans_used=0, entitlement_status='active';
      INSERT INTO analyses (id,owner_session_id,owner_user_id,status,created_at,updated_at) VALUES ('scan-1','session-1',NULL,'ready','2026-07-23T11:00:00.000Z','2026-07-23T11:00:00.000Z');
      INSERT INTO versions VALUES ('version-1','scan-1','Built reliable APIs and led platform delivery.','version_ready','2026-07-23T11:00:00.000Z');
    `);
    const request = () => new Request('https://example.com/api/resume/versions/version-1/rescan', {
      method: 'POST', headers: { origin: 'https://example.com', 'sec-fetch-site': 'same-origin', 'idempotency-key': 'rescan-key-123' }, body: '{}',
    });
    const originalBatch = DB.batch.bind(DB);
    let crashOnce = true;
    DB.batch = async (statements: unknown[]) => {
      const sql = (statements as ClaimSqliteStatement[]).map((statement) => statement.sql).join('\n');
      if (crashOnce && sql.includes("UPDATE versions SET status = 'rescanned'")) {
        crashOnce = false;
        throw new Error('worker crashed before finalization');
      }
      return originalBatch(statements);
    };
    try {
      vi.mocked(env).mockReturnValue({ DB, BASE_URL: 'https://example.com' } as never);
      vi.mocked(getSession).mockResolvedValue(session);
      await expect(rescanVersion(request(), 'version-1')).rejects.toThrow('worker crashed before finalization');
      expect(DB.query('SELECT ats_scans_used FROM resume_usage_ledger')).toEqual([{ ats_scans_used: 1 }]);
      expect(DB.query('SELECT status,response_json FROM resume_idempotency_keys')).toEqual([{ status: 104, response_json: null }]);

      vi.setSystemTime(new Date('2026-07-23T12:06:00.000Z'));
      const recovered = await rescanVersion(request(), 'version-1');
      const replay = await rescanVersion(request(), 'version-1');
      expect(replay).toEqual(recovered);
      expect(DB.query('SELECT ats_scans_used FROM resume_usage_ledger')).toEqual([{ ats_scans_used: 1 }]);
      expect(DB.query('SELECT status,response_json IS NOT NULL AS finalized FROM resume_idempotency_keys')).toEqual([{ status: 200, finalized: 1 }]);
    } finally {
      cleanup();
    }
  });

  it('guards anonymous claim SQL and child inserts against concurrent ownership changes', () => {
    const source = readFileSync(`${process.cwd()}/src/lib/server/resume.ts`, 'utf8');
    expect(source).toContain('resume_claim_in_progress');
    const claim = source.slice(source.indexOf('export async function claimAnonymousResumeResources'), source.indexOf('export async function createUpload'));
    expect(claim.match(/response_json IS NULL/g)).toHaveLength(10);
    expect(source).toContain('WHERE EXISTS (SELECT 1 FROM analyses WHERE id = ?)');
  });

  it('rejects OAuth claim while a live scan lease exists without moving ownership or quota', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb("INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',NULL,NULL,'2026-07-23T11:58:00.000Z','2026-07-23T11:58:00.000Z','lease-1');");
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await expect(claimAnonymousResumeResources(session, 'user-1'))
        .rejects.toMatchObject({ code: 'resume_claim_in_progress' });
      expect(DB.query('SELECT user_id FROM sessions')).toEqual([{ user_id: null }]);
      expect(DB.query('SELECT subject_key, anonymous_scans_used FROM resume_usage_ledger')).toEqual([
        { subject_key: 'session:session-1', anonymous_scans_used: 1 },
      ]);
    } finally {
      cleanup();
    }
  });

  it('claims after a stale pre-persistence lease and cancels its unearned quota debit', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb("INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',102,NULL,'2026-07-23T11:50:00.000Z','2026-07-23T11:50:00.000Z','lease-1');");
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await expect(claimAnonymousResumeResources(session, 'user-1')).resolves.toBeUndefined();
      expect(DB.query('SELECT user_id FROM sessions')).toEqual([{ user_id: 'user-1' }]);
      expect(DB.query('SELECT subject_key, anonymous_scans_used, role_slots_used FROM resume_usage_ledger')).toEqual([
        { subject_key: 'user:user-1', anonymous_scans_used: 0, role_slots_used: 0 },
      ]);
      expect(DB.query('SELECT scope FROM resume_idempotency_keys')).toEqual([]);
    } finally {
      cleanup();
    }
  });

  it('merges legacy role and rescan audit counters before deleting the session ledger', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb(`
      UPDATE resume_usage_ledger SET role_slots_used=2, rescans_used=3;
      INSERT INTO resume_usage_ledger VALUES ('user:user-1',0,4,0,5,0,'none','2026-07-23T11:00:00.000Z',0);
    `);
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await claimAnonymousResumeResources(session, 'user-1');
      expect(DB.query('SELECT subject_key,role_slots_used,rescans_used FROM resume_usage_ledger'))
        .toEqual([{ subject_key: 'user:user-1', role_slots_used: 6, rescans_used: 8 }]);
    } finally {
      cleanup();
    }
  });

  it('cancels only a stale paid reservation while preserving prior anonymous usage', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb(`
      UPDATE resume_usage_ledger SET ats_scans_used = 1, entitlement_status = 'active';
      INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',103,NULL,'2026-07-23T11:50:00.000Z','2026-07-23T11:50:00.000Z','lease-1');
    `);
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await expect(claimAnonymousResumeResources(session, 'user-1')).resolves.toBeUndefined();
      expect(DB.query('SELECT anonymous_scans_used, ats_scans_used FROM resume_usage_ledger')).toEqual([
        { anonymous_scans_used: 1, ats_scans_used: 0 },
      ]);
    } finally {
      cleanup();
    }
  });

  it('does not refund prior usage when a stale Worker died before reserving quota', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb("INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',NULL,NULL,'2026-07-23T11:50:00.000Z','2026-07-23T11:50:00.000Z','lease-1');");
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await expect(claimAnonymousResumeResources(session, 'user-1')).resolves.toBeUndefined();
      expect(DB.query('SELECT subject_key, anonymous_scans_used FROM resume_usage_ledger')).toEqual([
        { subject_key: 'user:user-1', anonymous_scans_used: 1 },
      ]);
    } finally {
      cleanup();
    }
  });

  it('preserves earned quota when a stale lease already persisted its analysis', async () => {
    vi.setSystemTime(new Date('2026-07-23T12:00:00.000Z'));
    const { DB, cleanup } = claimDb(`
      INSERT INTO resume_idempotency_keys VALUES ('session:session-1:scan','key-1','hash',102,NULL,'2026-07-23T11:50:00.000Z','2026-07-23T11:50:00.000Z','lease-1');
      INSERT INTO analyses (id, owner_session_id, owner_user_id, created_at, updated_at) VALUES ('scan-1','session-1',NULL,'2026-07-23T11:51:00.000Z','2026-07-23T11:51:00.000Z');
    `);
    try {
      vi.mocked(env).mockReturnValue({ DB } as never);
      await expect(claimAnonymousResumeResources(session, 'user-1')).resolves.toBeUndefined();
      expect(DB.query('SELECT owner_user_id FROM analyses')).toEqual([{ owner_user_id: 'user-1' }]);
      expect(DB.query('SELECT subject_key, anonymous_scans_used FROM resume_usage_ledger')).toEqual([
        { subject_key: 'user:user-1', anonymous_scans_used: 1 },
      ]);
    } finally {
      cleanup();
    }
  });
});

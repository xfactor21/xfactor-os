import { describe, expect, it } from 'vitest';
import { canPushWorkspace, syncReadyAfterPull } from './syncAdapter';
import type { WorkspaceState } from './domain';
import { freshWorkspace, newIncident } from './store';
import { SupabaseWorkspaceSyncAdapter, type SyncClientLike, type SyncQueryBuilder } from './syncAdapter';
import { resolveSyncConflict } from './workspaceMerge';

/**
 * In-memory fake of the slice of Supabase the adapter uses: one
 * xfactor_workspaces row with conditional-update semantics
 * (update ... where owner_id = ? and updated_at = ?).
 */
class FakeSupabase implements SyncClientLike {
  row: { owner_id: string; payload: unknown; updated_at: string } | null = null;
  failPulls = false;

  from(): SyncQueryBuilder {
    let mode: 'select' | 'update' | 'insert' = 'select';
    let values: Record<string, unknown> = {};
    const filters = new Map<string, unknown>();
    const builder: SyncQueryBuilder = {
      select: () => builder,
      eq: (column, value) => { filters.set(column, value); return builder; },
      maybeSingle: async () => {
        if (this.failPulls) return { data: null, error: new Error('network down') };
        if (!this.row) return { data: null, error: null };
        return { data: { payload: this.row.payload, updated_at: this.row.updated_at }, error: null };
      },
      update: (v) => { mode = 'update'; values = v; return builder; },
      insert: (v) => { mode = 'insert'; values = v; return builder; },
      then: async (onfulfilled) => {
        let result: { data: Array<Record<string, unknown>> | null; error: unknown };
        if (mode === 'update') {
          const matches = this.row
            && filters.get('owner_id') === this.row.owner_id
            && filters.get('updated_at') === this.row.updated_at;
          if (matches) {
            this.row = { owner_id: String(values.owner_id), payload: values.payload, updated_at: String(values.updated_at) };
            result = { data: [{ updated_at: this.row.updated_at }], error: null };
          } else {
            result = { data: [], error: null };
          }
        } else if (mode === 'insert') {
          if (this.row) {
            result = { data: null, error: new Error('duplicate key value violates unique constraint') };
          } else {
            this.row = { owner_id: String(values.owner_id), payload: values.payload, updated_at: String(values.updated_at) };
            result = { data: [{ updated_at: this.row.updated_at }], error: null };
          }
        } else {
          result = { data: null, error: null };
        }
        return onfulfilled(result);
      },
    };
    return builder;
  }
}

function wsNamed(name: string): WorkspaceState {
  return { ...freshWorkspace(), incidents: [newIncident(name)], updatedAt: Date.now() };
}

function adapterFor(fake: FakeSupabase) {
  return new SupabaseWorkspaceSyncAdapter('owner-1', fake, true);
}

describe('SupabaseWorkspaceSyncAdapter conditional push (B4)', () => {
  it('first push inserts when no remote row exists', async () => {
    const fake = new FakeSupabase();
    const result = await adapterFor(fake).push(wsNamed('FIRST'), null);
    expect(result.status).toBe('pushed');
    expect(fake.row).not.toBeNull();
  });

  it('push with the pulled version succeeds and advances the version', async () => {
    const fake = new FakeSupabase();
    const adapter = adapterFor(fake);
    const first = await adapter.push(wsNamed('V1'), null);
    expect(first.status).toBe('pushed');
    const pulled = await adapter.pull();
    expect(pulled.workspace?.incidents[0].name).toBe('V1');
    const second = await adapter.push(wsNamed('V2'), pulled.serverUpdatedAt);
    expect(second.status).toBe('pushed');
    if (second.status === 'pushed') expect(second.serverUpdatedAt).not.toBe(pulled.serverUpdatedAt);
  });

  it('push with a stale version is refused as a conflict and does not overwrite', async () => {
    const fake = new FakeSupabase();
    const adapter = adapterFor(fake);
    await adapter.push(wsNamed('REMOTE TRUTH'), null);
    const stale = await adapter.push(wsNamed('STALE OVERWRITE ATTEMPT'), '1970-01-01T00:00:00.000Z');
    expect(stale.status).toBe('conflict');
    if (stale.status === 'conflict') {
      expect(stale.remote?.incidents[0].name).toBe('REMOTE TRUTH');
    }
    const after = await adapter.pull();
    expect(after.workspace?.incidents[0].name).toBe('REMOTE TRUTH');
  });

  it('push with no version seen refuses to overwrite an existing row', async () => {
    const fake = new FakeSupabase();
    const adapter = adapterFor(fake);
    await adapter.push(wsNamed('EXISTING'), null);
    const blind = await adapter.push(wsNamed('BLIND'), null);
    expect(blind.status).toBe('conflict');
  });

  it('pull failure rejects (the caller keeps pushes disabled)', async () => {
    const fake = new FakeSupabase();
    fake.failPulls = true;
    await expect(adapterFor(fake).pull()).rejects.toThrow('network down');
  });

  it('refuses to push an invalid workspace', async () => {
    const fake = new FakeSupabase();
    await expect(adapterFor(fake).push({} as WorkspaceState, null)).rejects.toThrow('invalid');
  });
});

describe('two-client acceptance scenario (B4)', () => {
  it('offline client A cannot overwrite client B; merge resolution preserves both', async () => {
    const fake = new FakeSupabase();
    const clientA = adapterFor(fake);
    const clientB = adapterFor(fake);

    // B seeds the remote and keeps working.
    await clientB.push(wsNamed('B SEED'), null);
    const bPull = await clientB.pull();

    // A loads while its pull is forced to fail: A never learns the server
    // version, so its later push must conflict instead of overwriting.
    fake.failPulls = true;
    await expect(clientA.pull()).rejects.toThrow();
    fake.failPulls = false;

    // B edits and pushes successfully.
    const bEdit = wsNamed('B NEWER WORK');
    const bPush = await clientB.push(bEdit, bPull.serverUpdatedAt);
    expect(bPush.status).toBe('pushed');

    // A reconnects and edits from its stale local copy, then pushes with
    // no server version: conflict, B's data intact.
    const aLocal = wsNamed('A OFFLINE WORK');
    const aPush = await clientA.push(aLocal, null);
    expect(aPush.status).toBe('conflict');
    const check = await clientB.pull();
    expect(check.workspace?.incidents[0].name).toBe('B NEWER WORK');

    // A chooses Merge: both incidents survive, and the merged push lands.
    if (aPush.status !== 'conflict') throw new Error('expected conflict');
    const merged = resolveSyncConflict(aLocal, aPush.remote!, 'merge');
    expect(merged.incidents.map(i => i.name).sort()).toEqual(['A OFFLINE WORK', 'B NEWER WORK']);
    const mergedPush = await clientA.push(merged, aPush.serverUpdatedAt);
    expect(mergedPush.status).toBe('pushed');
    const final = await clientB.pull();
    expect(final.workspace?.incidents.map(i => i.name).sort()).toEqual(['A OFFLINE WORK', 'B NEWER WORK']);
  });
});


describe('caller push gate (B4 .finally() regression)', () => {
  it('a failed pull never enables pushes', () => {
    expect(syncReadyAfterPull('failure')).toBe(false);
    expect(syncReadyAfterPull('success')).toBe(true);
  });

  it('push requires sign-in, a successful pull, and no pending conflict', () => {
    expect(canPushWorkspace({ signedIn: true, syncReady: true, conflictPending: false })).toBe(true);
    expect(canPushWorkspace({ signedIn: true, syncReady: false, conflictPending: false })).toBe(false);
    expect(canPushWorkspace({ signedIn: false, syncReady: true, conflictPending: false })).toBe(false);
    expect(canPushWorkspace({ signedIn: true, syncReady: true, conflictPending: true })).toBe(false);
  });
});

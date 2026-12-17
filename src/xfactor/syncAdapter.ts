import { supabase, supabaseConfigured } from '../lib/supabase';
import type { WorkspaceState } from './domain';
import { migrateWorkspacePayload, normalizeWorkspace } from './store';

/**
 * Cloud sync with a conditional push (Phase 1, B4).
 *
 * The old adapter upserted the whole workspace unconditionally, and the
 * caller enabled pushes even when the initial pull had failed — a device
 * that could not pull could silently overwrite newer work from another
 * device. Now:
 * - `pull()` returns the server's `updated_at` alongside the workspace;
 * - `push(state, expectedServerUpdatedAt)` only writes if the server row
 *   still carries the `updated_at` seen at pull/last-push time. If the row
 *   moved, the push is refused and the current remote is returned as a
 *   conflict for the user to resolve (Keep mine / Take remote / Merge);
 * - the caller enables pushes only after a successful pull.
 */

export interface PullResult {
  workspace: WorkspaceState | null;
  serverUpdatedAt: string | null;
}

export type PushResult =
  | { status: 'pushed'; serverUpdatedAt: string | null }
  | { status: 'conflict'; remote: WorkspaceState | null; serverUpdatedAt: string | null };

export interface WorkspaceSyncAdapter {
  pull(): Promise<PullResult>;
  push(state: WorkspaceState, expectedServerUpdatedAt: string | null): Promise<PushResult>;
}

/** Minimal structural slice of the Supabase query builder this adapter uses. */
export interface SyncQueryBuilder {
  select(columns: string): SyncQueryBuilder;
  eq(column: string, value: unknown): SyncQueryBuilder;
  maybeSingle(): Promise<{ data: Record<string, unknown> | null; error: unknown }>;
  update(values: Record<string, unknown>): SyncQueryBuilder;
  insert(values: Record<string, unknown>): SyncQueryBuilder;
  then<TResult>(onfulfilled: (value: { data: Array<Record<string, unknown>> | null; error: unknown }) => TResult): Promise<TResult>;
}

export interface SyncClientLike {
  from(table: string): SyncQueryBuilder;
}

interface WorkspaceRow {
  payload?: unknown;
  updated_at?: unknown;
}

export class SupabaseWorkspaceSyncAdapter implements WorkspaceSyncAdapter {
  private ownerId: string;
  private client: SyncClientLike;
  private configured: boolean;

  constructor(ownerId: string, client?: SyncClientLike, configured: boolean = supabaseConfigured) {
    this.ownerId = ownerId;
    this.client = client ?? (supabase as unknown as SyncClientLike);
    this.configured = configured;
  }

  async pull(): Promise<PullResult> {
    if (!this.configured) return { workspace: null, serverUpdatedAt: null };
    const { data, error } = await this.client.from('xfactor_workspaces').select('payload, updated_at').eq('owner_id', this.ownerId).maybeSingle();
    if (error) throw error;
    const row = (data ?? null) as WorkspaceRow | null;
    if (!row) return { workspace: null, serverUpdatedAt: null };
    const workspace = normalizeWorkspace(migrateWorkspacePayload(row.payload) ?? row.payload);
    return {
      workspace,
      serverUpdatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    };
  }

  async push(state: WorkspaceState, expectedServerUpdatedAt: string | null): Promise<PushResult> {
    if (!this.configured) return { status: 'pushed', serverUpdatedAt: null };
    const clean = normalizeWorkspace(state);
    if (!clean) throw new Error('Refusing to sync an invalid xFactor.OS workspace payload.');
    // The version stamp must strictly advance: two pushes inside the same
    // millisecond would otherwise produce an identical updated_at and the
    // conditional check could not tell the writes apart.
    const expectedMs = expectedServerUpdatedAt ? Date.parse(expectedServerUpdatedAt) : NaN;
    const stampMs = Number.isFinite(expectedMs) && Date.now() <= expectedMs ? expectedMs + 1 : Date.now();
    const row = {
      owner_id: this.ownerId,
      schema_version: clean.schemaVersion,
      payload: clean,
      updated_at: new Date(stampMs).toISOString(),
    };

    if (expectedServerUpdatedAt) {
      // Conditional update: write only if the server row is still the one
      // we pulled. Zero updated rows means another session moved it.
      const { data, error } = await this.client
        .from('xfactor_workspaces')
        .update(row)
        .eq('owner_id', this.ownerId)
        .eq('updated_at', expectedServerUpdatedAt)
        .select('updated_at');
      if (error) throw error;
      if (data && data.length > 0) {
        const updatedAt = data[0]?.updated_at;
        return { status: 'pushed', serverUpdatedAt: typeof updatedAt === 'string' ? updatedAt : row.updated_at };
      }
      const current = await this.pull();
      return { status: 'conflict', remote: current.workspace, serverUpdatedAt: current.serverUpdatedAt };
    }

    // No server version seen yet: insert only if no row exists. An existing
    // row we never pulled is a conflict, not something to overwrite blind.
    const existing = await this.pull();
    if (existing.serverUpdatedAt || existing.workspace) {
      return { status: 'conflict', remote: existing.workspace, serverUpdatedAt: existing.serverUpdatedAt };
    }
    const { data, error } = await this.client
      .from('xfactor_workspaces')
      .insert(row)
      .select('updated_at');
    if (error) {
      // Lost an insert race against another session: surface as conflict.
      const current = await this.pull();
      if (current.serverUpdatedAt || current.workspace) {
        return { status: 'conflict', remote: current.workspace, serverUpdatedAt: current.serverUpdatedAt };
      }
      throw error;
    }
    const updatedAt = data?.[0]?.updated_at;
    return { status: 'pushed', serverUpdatedAt: typeof updatedAt === 'string' ? updatedAt : row.updated_at };
  }
}

/**
 * Caller-side push gate (B4). Pushes are enabled ONLY after a successful
 * pull — a failed pull must leave the gate closed so local edits can
 * never overwrite unseen remote work (the original bug set the flag in
 * `.finally()`). Kept as pure predicates so the gate is unit-tested
 * independently of the component wiring.
 */
export type PullOutcome = 'success' | 'failure';

export function syncReadyAfterPull(outcome: PullOutcome): boolean {
  return outcome === 'success';
}

export function canPushWorkspace(input: { signedIn: boolean; syncReady: boolean; conflictPending: boolean }): boolean {
  return input.signedIn && input.syncReady && !input.conflictPending;
}

import type { WorkspaceState } from './domain';
import { DAY_MS, STALE_AFTER_DAYS, incidentLastActivity, openIncidents, startOfDay } from './signalMetrics';
import { liveSignals } from './trash';

/**
 * Real Signal digest (Phase 4): the daily "damage report".
 *
 * Every number is computed from Tape/activity and entity
 * timestamps — real history only. Until the workspace has 2+
 * days of history the digest reports `hasHistory: false` and the
 * UI shows the honest "not enough history yet" state instead of
 * zeros dressed as data.
 *
 * Coverage trend reconstruction (7 days): an incident counts as
 * covered on day D when it existed by the end of D, is open
 * (not archived/trashed), has a next move, and had been edited
 * by the end of D (its last edit on/before D is evidence the
 * next move was in place then; edits after D do not backfill
 * earlier days). The denominator is incidents existing by D.
 * Days with no incidents report null, never 0%.
 */

export interface CoverageDay {
  dayStart: number;
  /** 0–100, or null when no incidents existed that day. */
  coverage: number | null;
  covered: number;
  total: number;
}

export interface SignalDigest {
  hasHistory: boolean;
  /** Distinct days spanned by workspace evidence (incidents/signals/activity). */
  historyDays: number;
  loopsOpenedToday: number;
  loopsClosedToday: number;
  /** Incidents that crossed the stale threshold within the last 24h. */
  goneStale: Array<{ id: string; name: string; daysStale: number }>;
  /** Oldest → today, 7 entries. */
  coverageTrend: CoverageDay[];
  capturesToday: number;
}

export const DIGEST_FORMULAS = {
  opened: 'Loops opened today = tasks captured today.',
  closed: 'Loops closed today = tasks marked done today (completion time; older tasks use their last update).',
  goneStale: `Gone stale = open incidents whose last activity crossed ${STALE_AFTER_DAYS} days within the last 24 hours.`,
  trend: 'Coverage trend reconstructs each past day from creation and edit timestamps: an incident counts as covered on a day if it existed then, has a next move, and had been edited by that day. Days before any incident existed show no value, not 0%.',
} as const;

function historySpanDays(state: WorkspaceState, now: number): number {
  let earliest = Infinity;
  for (const incident of state.incidents) earliest = Math.min(earliest, incident.createdAt);
  for (const signal of state.signals) earliest = Math.min(earliest, signal.createdAt);
  for (const entry of state.activity) earliest = Math.min(earliest, entry.createdAt);
  if (!Number.isFinite(earliest)) return 0;
  return Math.floor((startOfDay(now) - startOfDay(earliest)) / DAY_MS) + 1;
}

function coverageForDay(state: WorkspaceState, dayStart: number): CoverageDay {
  const dayEnd = dayStart + DAY_MS - 1;
  const existing = openIncidents(state).filter(i => i.createdAt <= dayEnd);
  const covered = existing.filter(i => {
    if (i.nextMove.trim().length === 0) return false;
    // Evidence the next move was in place by this day: the incident's
    // edit clock (updatedAt) or an "Updated incident" Tape entry at
    // or before day end. A next move added on day 5 must not
    // backfill coverage onto days 1–4.
    const editEvidence = Math.max(
      i.updatedAt <= dayEnd ? i.updatedAt : 0,
      ...state.activity
        .filter(a => a.incidentId === i.id && a.label === 'Updated incident' && a.createdAt <= dayEnd)
        .map(a => a.createdAt),
    );
    return editEvidence > 0;
  });
  return {
    dayStart,
    coverage: existing.length === 0 ? null : Math.round((covered.length / existing.length) * 100),
    covered: covered.length,
    total: existing.length,
  };
}

export function computeSignalDigest(state: WorkspaceState, now: number = Date.now()): SignalDigest {
  const historyDays = historySpanDays(state, now);
  const hasHistory = historyDays >= 2;
  const dayStart = startOfDay(now);
  const signals = liveSignals(state);

  const loopsOpenedToday = signals.filter(s => s.type === 'task' && s.createdAt >= dayStart).length;
  const loopsClosedToday = signals.filter(s => s.type === 'task' && s.done && (s.completedAt ?? s.updatedAt) >= dayStart).length;
  const capturesToday = signals.filter(s => s.createdAt >= dayStart).length;

  const staleThreshold = STALE_AFTER_DAYS * DAY_MS;
  const goneStale = openIncidents(state)
    .map(incident => ({ incident, lastActivityAt: incidentLastActivity(incident, state.activity) }))
    .filter(({ lastActivityAt }) => {
      const quietFor = now - lastActivityAt;
      return quietFor >= staleThreshold && quietFor < staleThreshold + DAY_MS;
    })
    .sort((a, b) => a.lastActivityAt - b.lastActivityAt)
    .map(({ incident, lastActivityAt }) => ({
      id: incident.id,
      name: incident.name,
      daysStale: Math.floor((now - lastActivityAt) / DAY_MS),
    }));

  const coverageTrend: CoverageDay[] = [];
  for (let back = 6; back >= 0; back -= 1) {
    coverageTrend.push(coverageForDay(state, dayStart - back * DAY_MS));
  }

  return { hasHistory, historyDays, loopsOpenedToday, loopsClosedToday, goneStale, coverageTrend, capturesToday };
}

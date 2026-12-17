import type { ActivityEvent, Incident, Signal, WorkspaceState } from './domain';
import { liveIncidents, liveSignals } from './trash';

/**
 * Computed Signal metrics (Phase 3, M4 + P8).
 *
 * The random-walk "SIGNAL %" is gone. Every number the shell shows is
 * derived from workspace data by the formulas stated here and in the
 * UI — no number without its evidence. There is no Math.random in
 * this module or any telemetry path.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const STALE_AFTER_DAYS = 7;

export const SIGNAL_FORMULAS = {
  coverage: 'Next-move coverage = open incidents with a next move ÷ all open incidents × 100. Open = not archived, not in Trash.',
  stale: `Stale = open incidents with no activity for ${STALE_AFTER_DAYS}+ days. Activity = the incident's last edit or its newest Tape entry.`,
  captures: 'Captures (24h) = signals captured in the last 24 hours.',
  closedToday: 'Open loops closed today = tasks marked done today (completion time; older tasks use their last update).',
  heat: 'Heat = 50% activity recency (100 today → 0 at 14 days) + 35% open loops (25 per open task, max 100) + priority boost (LOW 0, MEDIUM 5, HIGH 10, CRITICAL 15) + status adjustment (BREACH +10, FERAL +5, LIVE 0, DORMANT −10), clamped 0–100. A manual override replaces the derived value until cleared.',
} as const;

/** Open incidents: live (not trashed) and not archived. */
export function openIncidents(state: WorkspaceState): Incident[] {
  return liveIncidents(state).filter(i => !i.archived);
}

/** Newest activity timestamp per incident id. */
function lastActivityByIncident(activity: ActivityEvent[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of activity) {
    if (!entry.incidentId) continue;
    const prev = map.get(entry.incidentId);
    if (prev === undefined || entry.createdAt > prev) map.set(entry.incidentId, entry.createdAt);
  }
  return map;
}

/** Last time anything happened to an incident: edit, Tape entry, or creation. */
export function incidentLastActivity(incident: Incident, activity: ActivityEvent[]): number {
  let last = Math.max(incident.createdAt, incident.updatedAt);
  for (const entry of activity) {
    if (entry.incidentId === incident.id && entry.createdAt > last) last = entry.createdAt;
  }
  return last;
}

export interface StaleIncident {
  incident: Incident;
  lastActivityAt: number;
  daysStale: number;
}

export interface SignalMetrics {
  /** 0–100, or null when there are no open incidents to cover. */
  nextMoveCoverage: number | null;
  coveredIncidents: Incident[];
  uncoveredIncidents: Incident[];
  staleIncidents: StaleIncident[];
  captures24h: Signal[];
  loopsClosedToday: Signal[];
  openIncidentCount: number;
  openLoopCount: number;
}

export function startOfDay(at: number): number {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function computeSignalMetrics(state: WorkspaceState, now: number = Date.now()): SignalMetrics {
  const open = openIncidents(state);
  const signals = liveSignals(state);
  const activityByIncident = lastActivityByIncident(state.activity);

  const covered = open.filter(i => i.nextMove.trim().length > 0);
  const uncovered = open.filter(i => i.nextMove.trim().length === 0);
  const nextMoveCoverage = open.length === 0 ? null : Math.round((covered.length / open.length) * 100);

  const staleIncidents = open
    .map(incident => {
      const lastActivityAt = Math.max(
        incident.createdAt,
        incident.updatedAt,
        activityByIncident.get(incident.id) ?? 0,
      );
      return { incident, lastActivityAt, daysStale: Math.floor((now - lastActivityAt) / DAY_MS) };
    })
    .filter(entry => now - entry.lastActivityAt >= STALE_AFTER_DAYS * DAY_MS)
    .sort((a, b) => a.lastActivityAt - b.lastActivityAt);

  const captures24h = signals
    .filter(s => s.createdAt >= now - DAY_MS && s.createdAt <= now)
    .sort((a, b) => b.createdAt - a.createdAt);

  const dayStart = startOfDay(now);
  const loopsClosedToday = signals
    .filter(s => s.type === 'task' && s.done && (s.completedAt ?? s.updatedAt) >= dayStart)
    .sort((a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt));

  const openLoopCount = signals.filter(s => s.type === 'task' && !s.done).length;

  return {
    nextMoveCoverage,
    coveredIncidents: covered,
    uncoveredIncidents: uncovered,
    staleIncidents,
    captures24h,
    loopsClosedToday,
    openIncidentCount: open.length,
    openLoopCount,
  };
}

/* ---------------- Derived heat (P8) ---------------- */

export interface HeatBreakdown {
  derived: number;
  recencyScore: number;
  openLoopScore: number;
  priorityBoost: number;
  statusAdjustment: number;
  openLoops: number;
  daysSinceActivity: number;
}

const PRIORITY_BOOST: Record<Incident['priority'], number> = { LOW: 0, MEDIUM: 5, HIGH: 10, CRITICAL: 15 };
const STATUS_ADJUSTMENT: Record<Incident['status'], number> = { BREACH: 10, FERAL: 5, LIVE: 0, DORMANT: -10 };

export function heatBreakdown(incident: Incident, signals: Signal[], activity: ActivityEvent[], now: number = Date.now()): HeatBreakdown {
  const lastActivityAt = incidentLastActivity(incident, activity);
  const daysSinceActivity = Math.max(0, (now - lastActivityAt) / DAY_MS);
  const recencyScore = Math.max(0, 100 - (daysSinceActivity * 100) / 14);
  const openLoops = signals.filter(s => s.incidentId === incident.id && s.type === 'task' && !s.done && s.deletedAt === undefined).length;
  const openLoopScore = Math.min(100, openLoops * 25);
  const priorityBoost = PRIORITY_BOOST[incident.priority];
  const statusAdjustment = STATUS_ADJUSTMENT[incident.status];
  const derived = Math.max(0, Math.min(100, Math.round(0.5 * recencyScore + 0.35 * openLoopScore + priorityBoost + statusAdjustment)));
  return { derived, recencyScore, openLoopScore, priorityBoost, statusAdjustment, openLoops, daysSinceActivity };
}

/** The heat the UI shows: manual override when set, derived otherwise. */
export function effectiveHeat(incident: Incident, signals: Signal[], activity: ActivityEvent[], now: number = Date.now()): number {
  if (incident.heatOverride !== undefined) return Math.max(0, Math.min(100, Math.round(incident.heatOverride)));
  return heatBreakdown(incident, signals, activity, now).derived;
}

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Incident, Signal, WorkspaceState } from './domain';
import { computeSignalMetrics, effectiveHeat, heatBreakdown, DAY_MS } from './signalMetrics';

// Fixed "now": 2026-12-15 12:00 local time.
const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();

function incident(partial: Partial<Incident> & { id: string }): Incident {
  return {
    name: partial.id, kind: 'TEST', tagline: '', description: '', nextMove: '',
    heat: 50, open: 0, done: 0, status: 'LIVE', priority: 'MEDIUM', tags: [],
    pileIds: [], relatedIncidentIds: [], archived: false,
    createdAt: NOW - 30 * DAY_MS, updatedAt: NOW, ...partial,
  };
}

function signal(partial: Partial<Signal> & { id: string }): Signal {
  return {
    text: partial.id, type: 'spark', pinned: false, done: false,
    createdAt: NOW, updatedAt: NOW, ...partial,
  };
}

function workspace(partial: Partial<WorkspaceState>): WorkspaceState {
  return {
    schemaVersion: 2, updatedAt: NOW, incidents: [], piles: [], signals: [],
    assets: [], activity: [], positions: {}, savedLayouts: [],
    spatialBundles: [], tombstones: [], ...partial,
  };
}

describe('computeSignalMetrics (M4)', () => {
  it('next-move coverage counts only open incidents', () => {
    const ws = workspace({
      incidents: [
        incident({ id: 'a', nextMove: 'Ship it' }),
        incident({ id: 'b', nextMove: 'Call supplier' }),
        incident({ id: 'c', nextMove: '  ' }),
        incident({ id: 'd', nextMove: 'Write docs' }),
        incident({ id: 'archived', nextMove: '', archived: true }),
        incident({ id: 'trashed', nextMove: '', deletedAt: NOW }),
      ],
    });
    const metrics = computeSignalMetrics(ws, NOW);
    // Hand-computed: 3 of 4 open incidents have a next move = 75%.
    expect(metrics.openIncidentCount).toBe(4);
    expect(metrics.nextMoveCoverage).toBe(75);
    expect(metrics.uncoveredIncidents.map(i => i.id)).toEqual(['c']);
  });

  it('coverage is null (not 0, not fake) with no open incidents', () => {
    expect(computeSignalMetrics(workspace({}), NOW).nextMoveCoverage).toBeNull();
  });

  it('stale = no activity for 7+ days, Tape activity counts', () => {
    const ws = workspace({
      incidents: [
        incident({ id: 'stale8', updatedAt: NOW - 8 * DAY_MS }),
        incident({ id: 'stale7', updatedAt: NOW - 7 * DAY_MS }),
        incident({ id: 'fresh', updatedAt: NOW - 6 * DAY_MS }),
        incident({ id: 'tape-fresh', updatedAt: NOW - 20 * DAY_MS }),
      ],
      activity: [
        { id: 'act1', type: 'incident', label: 'Edited', incidentId: 'tape-fresh', createdAt: NOW - DAY_MS },
      ],
    });
    const metrics = computeSignalMetrics(ws, NOW);
    expect(metrics.staleIncidents.map(s => s.incident.id)).toEqual(['stale8', 'stale7']);
    expect(metrics.staleIncidents[0].daysStale).toBe(8);
  });

  it('captures (24h) uses a rolling 24-hour window', () => {
    const ws = workspace({
      signals: [
        signal({ id: 'recent', createdAt: NOW - 60 * 60 * 1000 }),
        signal({ id: 'edge', createdAt: NOW - DAY_MS }),
        signal({ id: 'old', createdAt: NOW - DAY_MS - 1000 }),
        signal({ id: 'trashed', createdAt: NOW, deletedAt: NOW }),
      ],
    });
    const metrics = computeSignalMetrics(ws, NOW);
    expect(metrics.captures24h.map(s => s.id)).toEqual(['recent', 'edge']);
  });

  it('loops closed today uses completion time, falling back to last update', () => {
    const ws = workspace({
      signals: [
        signal({ id: 'closed-today', type: 'task', done: true, completedAt: NOW - 1000, updatedAt: NOW - 1000 }),
        signal({ id: 'closed-yesterday', type: 'task', done: true, completedAt: NOW - DAY_MS, updatedAt: NOW }),
        signal({ id: 'legacy-done', type: 'task', done: true, updatedAt: NOW - 2000 }),
        signal({ id: 'still-open', type: 'task', done: false }),
        signal({ id: 'note-done', type: 'note', done: true, completedAt: NOW }),
      ],
    });
    const metrics = computeSignalMetrics(ws, NOW);
    expect(metrics.loopsClosedToday.map(s => s.id).sort()).toEqual(['closed-today', 'legacy-done']);
    expect(metrics.openLoopCount).toBe(1);
  });
});

describe('derived heat (P8)', () => {
  it('matches the stated formula by hand', () => {
    const inc = incident({ id: 'hot', priority: 'HIGH', status: 'FERAL', updatedAt: NOW });
    const signals = [
      signal({ id: 't1', type: 'task', incidentId: 'hot' }),
      signal({ id: 't2', type: 'task', incidentId: 'hot' }),
      signal({ id: 't3', type: 'task', incidentId: 'hot', done: true }),
    ];
    const breakdown = heatBreakdown(inc, signals, [], NOW);
    // recency 100 (today), loops 2×25=50, HIGH +10, FERAL +5
    // derived = 0.5×100 + 0.35×50 + 10 + 5 = 82.5 → 83
    expect(breakdown.recencyScore).toBe(100);
    expect(breakdown.openLoopScore).toBe(50);
    expect(breakdown.derived).toBe(83);
  });

  it('decays with quiet days and clamps at 0', () => {
    const inc = incident({ id: 'cold', priority: 'LOW', status: 'DORMANT', updatedAt: NOW - 7 * DAY_MS });
    const breakdown = heatBreakdown(inc, [], [], NOW);
    // recency 50 (7 of 14 days), loops 0, LOW +0, DORMANT −10 → 25 − 10 = 15
    expect(breakdown.derived).toBe(15);
    const ancient = incident({ id: 'ancient', priority: 'LOW', status: 'DORMANT', updatedAt: NOW - 40 * DAY_MS });
    expect(heatBreakdown(ancient, [], [], NOW).derived).toBe(0);
  });

  it('manual override wins until cleared', () => {
    const inc = incident({ id: 'manual', heatOverride: 12, updatedAt: NOW });
    expect(effectiveHeat(inc, [], [], NOW)).toBe(12);
    const cleared = { ...inc, heatOverride: undefined };
    expect(effectiveHeat(cleared, [], [], NOW)).toBe(heatBreakdown(cleared, [], [], NOW).derived);
  });
});

describe('no fake telemetry (M4 grep-proof)', () => {
  it('signalMetrics and the shell telemetry paths contain no Math.random', () => {
    const metricsSource = readFileSync(new URL('./signalMetrics.ts', import.meta.url), 'utf8');
    const metricsCode = metricsSource.split('\n').filter(line => !line.trim().startsWith('*') && !line.trim().startsWith('//')).join('\n');
    expect(metricsCode).not.toContain('Math.random');
    const shellSource = readFileSync(new URL('./ChaosDeck.tsx', import.meta.url), 'utf8');
    expect(shellSource).not.toContain('signalStrength');
    // RIOT scatter is layout randomization, not telemetry; it is the
    // only Math.random left in the shell and must stay labeled as such.
    const randomUses = shellSource.split('\n').filter(line => line.includes('Math.random'));
    expect(randomUses.length).toBeGreaterThan(0);
    expect(randomUses.every(line => line.includes('scatter') || line.includes('positions'))).toBe(true);
  });
});

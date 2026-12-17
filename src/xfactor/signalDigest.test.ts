import { beforeEach, describe, expect, it } from 'vitest';
import { freshWorkspace, newIncident, newSignal } from './store';
import { computeSignalDigest } from './signalDigest';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0, 0).getTime();
const NOW = at(15, 12); // Tue Dec 15, 2026 noon

/**
 * Three-plus-day fixture, hand-computed:
 * - A: created Dec 12, nextMove set, edited Dec 12.
 * - B: created Dec 13, no next move.
 * - C: created Dec 14, nextMove added Dec 15 (edit + Tape entry today).
 * - D: created Dec 6, last activity Dec 7 13:00 → crossed 7d stale
 *   within the last 24h (7d23h quiet at NOW), no next move.
 * Tasks: t1 created+open today; t2 created Dec 14, closed today;
 * t3 created+closed today. One spark today.
 *
 * Coverage trend (Dec 9 → Dec 15):
 *   Dec 9:  D only            → 0/1 = 0%
 *   Dec 10: D                 → 0%
 *   Dec 11: D                 → 0%
 *   Dec 12: A(covered), D     → 1/2 = 50%
 *   Dec 13: A, B, D           → 1/3 = 33%
 *   Dec 14: A, B, C(not yet), D → 1/4 = 25%
 *   Dec 15: A, B, C(covered), D → 2/4 = 50%
 */
function fixture() {
  const ws = freshWorkspace();
  const a = newIncident('ALPHA');
  a.createdAt = at(12, 10); a.updatedAt = at(12, 11); a.nextMove = 'Ship it';
  const b = newIncident('BETA');
  b.createdAt = at(13, 9); b.updatedAt = at(13, 9); b.nextMove = '';
  const c = newIncident('GAMMA');
  c.createdAt = at(14, 9); c.updatedAt = at(15, 8); c.nextMove = 'Call supplier';
  const d = newIncident('DELTA');
  d.createdAt = at(6, 9); d.updatedAt = at(7, 13); d.nextMove = '';
  ws.incidents = [a, b, c, d];

  const t1 = newSignal('opened today', 'task', a.id);
  t1.createdAt = at(15, 9); t1.updatedAt = at(15, 9);
  const t2 = newSignal('closed today', 'task', a.id);
  t2.createdAt = at(14, 9); t2.updatedAt = at(15, 10); t2.done = true; t2.completedAt = at(15, 10);
  const t3 = newSignal('opened and closed today', 'task', c.id);
  t3.createdAt = at(15, 8); t3.updatedAt = at(15, 11); t3.done = true; t3.completedAt = at(15, 11);
  const spark = newSignal('a thought', 'spark');
  spark.createdAt = at(15, 7); spark.updatedAt = at(15, 7);
  ws.signals = [t1, t2, t3, spark];

  ws.activity = [
    { id: 'e3', type: 'incident', label: 'Updated incident', incidentId: c.id, createdAt: at(15, 8) },
    { id: 'e2', type: 'incident', label: 'Created GAMMA', incidentId: c.id, createdAt: at(14, 9) },
    { id: 'e1', type: 'incident', label: 'Updated incident', incidentId: a.id, createdAt: at(12, 11) },
    { id: 'e0', type: 'incident', label: 'Created DELTA', incidentId: d.id, createdAt: at(6, 9) },
  ];
  return { ws, a, b, c, d };
}

describe('Signal digest (Phase 4 damage report)', () => {
  it('matches hand-computed values on the 3-day fixture', () => {
    const { ws, d } = fixture();
    const digest = computeSignalDigest(ws, NOW);
    expect(digest.hasHistory).toBe(true);
    expect(digest.historyDays).toBe(10); // Dec 6 → Dec 15 inclusive
    expect(digest.loopsOpenedToday).toBe(2);
    expect(digest.loopsClosedToday).toBe(2);
    expect(digest.capturesToday).toBe(3);
    expect(digest.goneStale).toEqual([{ id: d.id, name: 'DELTA', daysStale: 7 }]);
    expect(digest.coverageTrend.map(day => day.coverage)).toEqual([0, 0, 0, 50, 33, 25, 50]);
    expect(digest.coverageTrend.map(day => `${day.covered}/${day.total}`)).toEqual(['0/1', '0/1', '0/1', '1/2', '1/3', '1/4', '2/4']);
  });

  it('a next move added today does not backfill earlier days', () => {
    const { ws } = fixture();
    const digest = computeSignalDigest(ws, NOW);
    const dec14 = digest.coverageTrend[5];
    expect(dec14.covered).toBe(1); // only ALPHA; GAMMA's next move arrived Dec 15
  });

  it('fresh workspace shows the honest empty state, not zeros as data', () => {
    const digest = computeSignalDigest(freshWorkspace(), NOW);
    expect(digest.hasHistory).toBe(false);
    expect(digest.historyDays).toBe(0);
    expect(digest.coverageTrend.every(day => day.coverage === null)).toBe(true);
  });

  it('one-day-old workspace still lacks history', () => {
    const ws = freshWorkspace();
    const a = newIncident('TODAY');
    a.createdAt = at(15, 9); a.updatedAt = at(15, 9);
    ws.incidents = [a];
    const digest = computeSignalDigest(ws, NOW);
    expect(digest.historyDays).toBe(1);
    expect(digest.hasHistory).toBe(false);
  });

  it('incidents stale for 8+ days are not "gone stale" today', () => {
    const { ws, d } = fixture();
    d.updatedAt = at(5, 9); // 10 days quiet
    const digest = computeSignalDigest(ws, NOW);
    expect(digest.goneStale).toEqual([]);
  });

  it('archived and trashed incidents stay out of the trend', () => {
    const { ws, b } = fixture();
    b.archived = true;
    const digest = computeSignalDigest(ws, NOW);
    expect(digest.coverageTrend[6]).toMatchObject({ covered: 2, total: 3, coverage: 67 });
  });
});

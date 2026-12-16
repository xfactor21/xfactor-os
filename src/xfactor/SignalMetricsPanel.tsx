import { SIGNAL_FORMULAS, type SignalMetrics } from './signalMetrics';
import { RollingNumber, Tooltip } from './motion';

/**
 * Signal metrics surface (Phase 3, M4).
 *
 * All four computed metrics with their formulas and the underlying
 * lists — no number without its evidence. Numbers roll with the
 * Rolling Number primitive; stale incidents open their dossier.
 */
export default function SignalMetricsPanel({
  metrics,
  onOpenIncident,
}: {
  metrics: SignalMetrics;
  onOpenIncident: (incidentId: string) => void;
}) {
  return (
    <section className="xf-signal-metrics" aria-label="Computed Signal metrics">
      <div className="xf-metric-grid">
        <article className="xf-metric-card">
          <small>NEXT-MOVE COVERAGE</small>
          <b>
            <RollingNumber
              value={metrics.nextMoveCoverage}
              suffix="%"
              label={metrics.nextMoveCoverage === null ? 'Next-move coverage: no open incidents' : `Next-move coverage ${metrics.nextMoveCoverage} percent`}
            />
          </b>
          <p>{SIGNAL_FORMULAS.coverage}</p>
          {metrics.uncoveredIncidents.length > 0 ? (
            <ul className="xf-metric-list">
              {metrics.uncoveredIncidents.slice(0, 6).map(i => (
                <li key={i.id}><button onClick={() => onOpenIncident(i.id)}>{i.name} — no next move</button></li>
              ))}
              {metrics.uncoveredIncidents.length > 6 && <li>…and {metrics.uncoveredIncidents.length - 6} more without a next move</li>}
            </ul>
          ) : (
            <p className="xf-metric-clear">{metrics.openIncidentCount === 0 ? 'No open incidents yet.' : 'Every open incident has a next move.'}</p>
          )}
        </article>

        <article className="xf-metric-card">
          <small>STALE INCIDENTS (7+ DAYS)</small>
          <b><RollingNumber value={metrics.staleIncidents.length} label={`${metrics.staleIncidents.length} stale incidents`} /></b>
          <p>{SIGNAL_FORMULAS.stale}</p>
          {metrics.staleIncidents.length > 0 ? (
            <ul className="xf-metric-list">
              {metrics.staleIncidents.slice(0, 8).map(entry => (
                <li key={entry.incident.id}>
                  <button onClick={() => onOpenIncident(entry.incident.id)}>
                    {entry.incident.name} — {entry.daysStale}d quiet
                  </button>
                </li>
              ))}
              {metrics.staleIncidents.length > 8 && <li>…and {metrics.staleIncidents.length - 8} more</li>}
            </ul>
          ) : (
            <p className="xf-metric-clear">Nothing has gone quiet for a week.</p>
          )}
        </article>

        <article className="xf-metric-card">
          <small>CAPTURES (24H)</small>
          <b><RollingNumber value={metrics.captures24h.length} label={`${metrics.captures24h.length} captures in the last 24 hours`} /></b>
          <p>{SIGNAL_FORMULAS.captures}</p>
          {metrics.captures24h.length > 0 ? (
            <ul className="xf-metric-list">
              {metrics.captures24h.slice(0, 5).map(s => <li key={s.id}>{s.type.toUpperCase()} // {s.text.slice(0, 64)}</li>)}
              {metrics.captures24h.length > 5 && <li>…and {metrics.captures24h.length - 5} more below</li>}
            </ul>
          ) : (
            <p className="xf-metric-clear">No captures in the last 24 hours. Hotwire is waiting.</p>
          )}
        </article>

        <article className="xf-metric-card">
          <small>OPEN LOOPS CLOSED TODAY</small>
          <b><RollingNumber value={metrics.loopsClosedToday.length} label={`${metrics.loopsClosedToday.length} open loops closed today`} /></b>
          <p>{SIGNAL_FORMULAS.closedToday}</p>
          {metrics.loopsClosedToday.length > 0 ? (
            <ul className="xf-metric-list">
              {metrics.loopsClosedToday.slice(0, 5).map(s => <li key={s.id}>✓ {s.text.slice(0, 64)}</li>)}
              {metrics.loopsClosedToday.length > 5 && <li>…and {metrics.loopsClosedToday.length - 5} more</li>}
            </ul>
          ) : (
            <p className="xf-metric-clear">{metrics.openLoopCount} open loop{metrics.openLoopCount === 1 ? '' : 's'} still open. Close one and it lands here.</p>
          )}
        </article>
      </div>
    </section>
  );
}

/** Topbar coverage readout with the formula on hover/focus. */
export function CoverageReadout({ metrics }: { metrics: SignalMetrics }) {
  const value = metrics.nextMoveCoverage;
  return (
    <Tooltip text={`${SIGNAL_FORMULAS.coverage} ${metrics.coveredIncidents.length} of ${metrics.openIncidentCount} open incidents covered.`}>
      <span className="xf-coverage-readout">
        SIGNAL <RollingNumber value={value} suffix="%" label={value === null ? 'Next-move coverage: no open incidents' : `Next-move coverage ${value} percent`} /> COVERED
      </span>
    </Tooltip>
  );
}

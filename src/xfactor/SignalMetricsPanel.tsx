import { SIGNAL_FORMULAS, type SignalMetrics } from './signalMetrics';
import { DIGEST_FORMULAS, type SignalDigest } from './signalDigest';
import { RollingNumber, Tooltip } from './motion';

/**
 * Signal metrics surface (Phase 3, M4) + daily damage report
 * (Phase 4 digest).
 *
 * All computed metrics with their formulas and the underlying
 * lists — no number without its evidence. Numbers roll with the
 * Rolling Number primitive; stale incidents open their dossier.
 * The digest shows the honest "not enough history yet" state
 * until the workspace has 2+ days of real history.
 */
export default function SignalMetricsPanel({
  metrics,
  digest,
  onOpenIncident,
}: {
  metrics: SignalMetrics;
  digest?: SignalDigest;
  onOpenIncident: (incidentId: string) => void;
}) {
  return (
    <section className="xf-signal-metrics" aria-label="Computed Signal metrics">
      {digest && (
        <article className="xf-digest-card" aria-label="Daily damage report">
          <small>DAILY DAMAGE REPORT</small>
          {!digest.hasHistory ? (
            <p className="xf-metric-clear">Not enough history yet — the damage report needs 2+ days of real activity. This workspace has {digest.historyDays} day{digest.historyDays === 1 ? '' : 's'} so far. Nothing here is estimated.</p>
          ) : (
            <>
              <div className="xf-digest-grid">
                <div><b><RollingNumber value={digest.loopsOpenedToday} label={`${digest.loopsOpenedToday} loops opened today`} /></b><span>OPENED TODAY</span><p>{DIGEST_FORMULAS.opened}</p></div>
                <div><b><RollingNumber value={digest.loopsClosedToday} label={`${digest.loopsClosedToday} loops closed today`} /></b><span>CLOSED TODAY</span><p>{DIGEST_FORMULAS.closed}</p></div>
                <div><b><RollingNumber value={digest.capturesToday} label={`${digest.capturesToday} captures today`} /></b><span>CAPTURES TODAY</span><p>Signals captured since midnight.</p></div>
                <div><b><RollingNumber value={digest.goneStale.length} label={`${digest.goneStale.length} incidents gone stale`} /></b><span>GONE STALE</span><p>{DIGEST_FORMULAS.goneStale}</p></div>
              </div>
              {digest.goneStale.length > 0 && (
                <ul className="xf-metric-list">
                  {digest.goneStale.map(entry => (
                    <li key={entry.id}><button onClick={() => onOpenIncident(entry.id)}>{entry.name} — went quiet {entry.daysStale}d ago</button></li>
                  ))}
                </ul>
              )}
              <div className="xf-trend" aria-label="Next-move coverage, last 7 days">
                <small>NEXT-MOVE COVERAGE — 7 DAY TREND</small>
                <div className="xf-trend-bars">
                  {digest.coverageTrend.map(day => (
                    <div className="xf-trend-day" key={day.dayStart} title={day.coverage === null ? 'No incidents existed this day' : `${day.coverage}% (${day.covered}/${day.total})`}>
                      <i style={{ height: day.coverage === null ? '4%' : `${Math.max(4, day.coverage)}%` }} className={day.coverage === null ? 'is-empty' : ''} />
                      <span>{day.coverage === null ? '—' : `${day.coverage}%`}</span>
                      <small>{new Date(day.dayStart).toLocaleDateString('en-US', { weekday: 'narrow' })}</small>
                    </div>
                  ))}
                </div>
                <p>{DIGEST_FORMULAS.trend}</p>
              </div>
            </>
          )}
        </article>
      )}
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

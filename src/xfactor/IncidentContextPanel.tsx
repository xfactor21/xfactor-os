import { useState } from 'react';
import type { Incident, WorkspaceState } from './domain';
import { liveAssets, liveSignals } from './trash';

/**
 * Connected incident context (Phase 3, M8).
 *
 * The React replacement for the DOM-injected context panel: counts,
 * room shortcuts, attached material with detach, attach-existing,
 * and recent activity — all from workspace state, no DOM patching
 * and no dual-write persistence.
 */
export default function IncidentContextPanel({
  ws,
  incident,
  onNavigate,
  onAttach,
  onDetach,
}: {
  ws: WorkspaceState;
  incident: Incident;
  onNavigate: (target: 'vault' | 'lab' | 'signal') => void;
  onAttach: (assetId: string) => void;
  onDetach: (assetId: string) => void;
}) {
  const [attachId, setAttachId] = useState('');
  const signals = liveSignals(ws).filter(s => s.incidentId === incident.id);
  const openTasks = signals.filter(s => s.type === 'task' && !s.done).length;
  const assets = liveAssets(ws).filter(a => a.incidentId === incident.id && !a.archived);
  const studio = assets.filter(a => a.source === 'studio');
  const unassigned = liveAssets(ws).filter(a => !a.incidentId && !a.archived).slice(0, 80);
  const recent = ws.activity.filter(a => a.incidentId === incident.id).slice(0, 4);

  return (
    <section className="incident-context-panel" aria-label="Connected incident context">
      <div className="incident-context-head">
        <div><small>CONNECTED CONTEXT //</small><b>{incident.name}</b></div>
        <div className="incident-context-counts">
          <span>{openTasks} OPEN</span><span>{assets.length} ASSETS</span><span>{studio.length} LAB</span>
        </div>
      </div>
      <div className="incident-context-actions">
        <button onClick={() => onNavigate('vault')}>OPEN VAULT</button>
        <button onClick={() => onNavigate('lab')}>OPEN DESIGN LAB</button>
        <button onClick={() => onNavigate('signal')}>OPEN SIGNAL</button>
      </div>
      <div className="incident-context-assets">
        <div className="incident-context-label">ATTACHED MATERIAL</div>
        {assets.length ? assets.slice(0, 8).map(a => (
          <div className="incident-context-asset" key={a.id}>
            <span><i>{a.kind.toUpperCase()}</i>{a.name}</span>
            <button onClick={() => onDetach(a.id)} title="Detach from Incident">DETACH</button>
          </div>
        )) : <p>Nothing attached yet. Vault files, links, and Design Lab documents can live here.</p>}
        {assets.length > 8 && <p>{assets.length - 8} more in the Vault.</p>}
      </div>
      <div className="incident-context-attach">
        <select
          aria-label="Attach existing material"
          value={attachId}
          disabled={!unassigned.length}
          onChange={e => setAttachId(e.target.value)}
        >
          <option value="">{unassigned.length ? 'ATTACH EXISTING MATERIAL…' : 'NO UNASSIGNED MATERIAL'}</option>
          {unassigned.map(a => <option key={a.id} value={a.id}>{a.name} · {a.kind.toUpperCase()}</option>)}
        </select>
        <button
          disabled={!attachId}
          onClick={() => { if (attachId) { onAttach(attachId); setAttachId(''); } }}
        >
          ATTACH
        </button>
      </div>
      {recent.length > 0 && (
        <div className="incident-context-recent">
          {recent.map(a => <span key={a.id}>{a.type.toUpperCase()} // {a.label}</span>)}
        </div>
      )}
    </section>
  );
}

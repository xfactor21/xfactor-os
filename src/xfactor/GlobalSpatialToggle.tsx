import { Sparkles } from 'lucide-react';
import type { PlasmaController, PlasmaLook, PlasmaPolicy, SpatialMode } from './plasmaMode';

const LOOK_LABEL: Record<PlasmaLook, string> = {
  'neon-x': 'NEON X',
  'pink-riot': 'PINK RIOT',
  afterglow: 'AFTERGLOW',
  ultraviolet: 'ULTRAVIOLET',
  'acid-rain': 'ACID RAIN',
  'mono-x': 'MONO X',
};

const POLICY_LABEL: Record<PlasmaPolicy, string> = {
  session: 'THIS SESSION',
  '30m': '30 MIN',
  remember: 'UNTIL OFF',
};

const MODE_PREVIEW: Array<{ mode: SpatialMode; label: string; detail: string }> = [
  { mode: 'normal', label: 'NORMAL', detail: 'Flat cards, deterministic layout' },
  { mode: 'plasma', label: 'PLASMA', detail: 'Liquid surfaces fuse on contact' },
  { mode: 'matter', label: 'MATTER', detail: 'Materials: metal, crystal, cloud' },
];

/**
 * Global spatial organizer (Phase 3, P7).
 *
 * Look/policy controls stay visible in Normal mode — disabled with
 * a one-line explanation — and each mode carries a static preview
 * thumbnail, so first-time users can see what Plasma and Matter
 * offer before switching.
 */
export default function GlobalSpatialToggle({ plasma }: { plasma: PlasmaController }) {
  const setMode = (mode: SpatialMode) => plasma.setMode(mode);
  const spatialOff = plasma.mode === 'normal';

  return <div className={`xf-global-spatial ${plasma.transitioning ? "recasting" : ""}`} aria-label="Global spatial display mode" aria-busy={plasma.transitioning}>
    <div className="xf-global-spatial-modes" role="group" aria-label="Normal, Plasma, or Matter mode">
      <button disabled={plasma.transitioning} aria-pressed={plasma.mode === 'normal'} className={plasma.mode === 'normal' ? 'active normal' : 'normal'} onClick={() => setMode('normal')}>NORMAL</button>
      <button disabled={plasma.transitioning} aria-pressed={plasma.mode === 'plasma'} className={plasma.mode === 'plasma' ? 'active plasma' : 'plasma'} onClick={() => setMode('plasma')}><Sparkles size={11}/> PLASMA</button>
      <button disabled={plasma.transitioning} aria-pressed={plasma.mode === 'matter'} className={plasma.mode === 'matter' ? 'active matter' : 'matter'} onClick={() => setMode('matter')}>◆ MATTER</button>
    </div>
    <div className="xf-spatial-previews" role="group" aria-label="Spatial mode previews">
      {MODE_PREVIEW.map(preview => (
        <button
          key={preview.mode}
          className={`xf-spatial-preview preview-${preview.mode} ${plasma.mode === preview.mode ? 'active' : ''}`}
          disabled={plasma.transitioning}
          aria-pressed={plasma.mode === preview.mode}
          aria-label={`${preview.label} mode preview — ${preview.detail}`}
          title={`${preview.label}: ${preview.detail}`}
          onClick={() => setMode(preview.mode)}
        >
          <span className="xf-preview-art" aria-hidden="true"><i/><i/><i/></span>
          <span>{preview.label}</span>
        </button>
      ))}
    </div>
    {plasma.transitioning && <span className="xf-spatial-recast">RECASTING → {(plasma.targetMode ?? plasma.mode).toUpperCase()}</span>}
    {!plasma.transitioning && <div className="xf-global-spatial-options">
      <select aria-label="Spatial look" value={plasma.look} disabled={spatialOff} onChange={event => plasma.setLook(event.target.value as PlasmaLook)}>
        {(Object.keys(LOOK_LABEL) as PlasmaLook[]).map(look => <option key={look} value={look}>{LOOK_LABEL[look]}</option>)}
      </select>
      <select aria-label="Spatial mode duration" value={plasma.policy} disabled={spatialOff} onChange={event => plasma.setPolicy(event.target.value as PlasmaPolicy)}>
        {(Object.keys(POLICY_LABEL) as PlasmaPolicy[]).map(policy => <option key={policy} value={policy}>{POLICY_LABEL[policy]}</option>)}
      </select>
      {spatialOff && <span className="xf-spatial-disabled-note">Looks and duration apply in Plasma/Matter — pick a preview above to switch.</span>}
    </div>}
  </div>;
}

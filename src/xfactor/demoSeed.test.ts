import { describe, expect, it } from 'vitest';
import { DEMO_SAMPLE_INCIDENT_ID, DEMO_SEED_VERSION, countDemoUserItems } from './demo';
import { createDemoSeedWorkspace, DEMO_SEED_SUMMARY } from './demoSeed';
import { normalizeWorkspace } from './store';

const AT = 1_766_000_000_000;

describe('demo seed workspace', () => {
  it('creates a labeled, internally linked demo workspace', () => {
    const workspace = createDemoSeedWorkspace(AT);
    expect(workspace.demoWorkspace).toBe(true);
    expect(workspace.demoSeedVersion).toBe(DEMO_SEED_VERSION);
    expect(workspace.selectedIncidentId).toBe(DEMO_SAMPLE_INCIDENT_ID);
    expect(workspace.incidents).toHaveLength(DEMO_SEED_SUMMARY.incidents);
    expect(workspace.piles).toHaveLength(DEMO_SEED_SUMMARY.piles);
    expect(workspace.signals).toHaveLength(DEMO_SEED_SUMMARY.signals);
    expect(workspace.assets).toHaveLength(DEMO_SEED_SUMMARY.assets);
    expect(workspace.activity).toHaveLength(DEMO_SEED_SUMMARY.activity);
    expect(workspace.savedLayouts).toHaveLength(DEMO_SEED_SUMMARY.layouts);
    expect(workspace.spatialBundles).toHaveLength(DEMO_SEED_SUMMARY.bundles);

    for (const incident of workspace.incidents) expect(incident.demoSeed).toBe(true);
    for (const pile of workspace.piles) expect(pile.demoSeed).toBe(true);
    for (const signal of workspace.signals) expect(signal.demoSeed).toBe(true);
    for (const asset of workspace.assets) expect(asset.demoSeed).toBe(true);
    for (const activity of workspace.activity) {
      expect(activity.demoSeed).toBe(true);
      expect(activity.label.startsWith('[DEMO]')).toBe(true);
    }
    for (const layout of workspace.savedLayouts) expect(layout.demoSeed).toBe(true);
    for (const bundle of workspace.spatialBundles) expect(bundle.demoSeed).toBe(true);

    const incidentIds = new Set(workspace.incidents.map(incident => incident.id));
    const pileIds = new Set(workspace.piles.map(pile => pile.id));
    for (const signal of workspace.signals) {
      if (signal.incidentId) expect(incidentIds.has(signal.incidentId)).toBe(true);
    }
    for (const asset of workspace.assets) {
      if (asset.incidentId) expect(incidentIds.has(asset.incidentId)).toBe(true);
    }
    for (const incident of workspace.incidents) {
      for (const pileId of incident.pileIds) expect(pileIds.has(pileId)).toBe(true);
      expect(workspace.positions[incident.id]).toBeDefined();
    }
    expect(countDemoUserItems(workspace)).toBe(0);
  });

  it('keeps demo flags through workspace normalization', () => {
    const workspace = createDemoSeedWorkspace(AT);
    const normalized = normalizeWorkspace(JSON.parse(JSON.stringify(workspace)));
    expect(normalized).not.toBeNull();
    if (!normalized) throw new Error('seed workspace should normalize');
    expect(normalized.demoWorkspace).toBe(true);
    expect(normalized.demoSeedVersion).toBe(DEMO_SEED_VERSION);
    expect(normalized.incidents.every(incident => incident.demoSeed)).toBe(true);
    expect(normalized.signals.every(signal => signal.demoSeed)).toBe(true);
    expect(normalized.assets.every(asset => asset.demoSeed)).toBe(true);
    expect(normalized.activity.every(activity => activity.demoSeed)).toBe(true);
  });

  it('reset semantics return a pristine seed after user additions', () => {
    const workspace = createDemoSeedWorkspace(AT);
    workspace.signals = [{ ...workspace.signals[0], id: 'user-added', demoSeed: undefined, text: 'Mine' }, ...workspace.signals];
    workspace.incidents[0] = { ...workspace.incidents[0], name: 'Changed in play state' };
    expect(countDemoUserItems(workspace)).toBe(1);

    const reset = createDemoSeedWorkspace(AT + 1000);
    expect(countDemoUserItems(reset)).toBe(0);
    expect(reset.signals.some(signal => signal.id === 'user-added')).toBe(false);
    expect(reset.incidents.find(incident => incident.id === DEMO_SAMPLE_INCIDENT_ID)?.name).toBe('Signal Garden — Demo Project');
  });

  it('does not claim real customers, revenue, or sales', () => {
    const text = JSON.stringify(createDemoSeedWorkspace(AT)).toLowerCase();
    expect(text).not.toMatch(/paying customer|revenue|testimonial|case study|our customers|customers love/);
    expect(text).toContain('nothing here describes a real customer');
    expect(text).toContain('fictional');
    expect(text).toContain('demo');
  });
});

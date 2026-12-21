import type { ActivityEvent, Asset, Incident, Pile, Position, SavedLayout, Signal, SpatialBundle, WorkspaceState } from './domain';
import { DEMO_SAMPLE_INCIDENT_ID, DEMO_SEED_VERSION } from './demo';
import { DEMO_SAMPLE_FILES } from './demoSample';

/**
 * Seeded content for the xFactor.OS web demo.
 *
 * This is sample data, labeled as such everywhere it renders. It is
 * created only on a genuinely first demo load (see
 * shouldSeedDemoWorkspace in demo.ts) and restored by Reset demo
 * data. A returning user's real workspace is never seeded.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function incident(partial: Partial<Incident> & Pick<Incident, 'id' | 'name'>, at: number): Incident {
  return {
    kind: 'DEMO / PROJECT',
    tagline: '',
    description: '',
    nextMove: '',
    heat: 50,
    open: 0,
    done: 0,
    status: 'LIVE',
    priority: 'MEDIUM',
    tags: ['demo-seed'],
    pileIds: [],
    relatedIncidentIds: [],
    archived: false,
    createdAt: at,
    updatedAt: at,
    demoSeed: true,
    ...partial,
  };
}

function signal(partial: Partial<Signal> & Pick<Signal, 'id' | 'text' | 'type'>, at: number): Signal {
  return {
    pinned: false,
    done: false,
    createdAt: at,
    updatedAt: at,
    demoSeed: true,
    ...partial,
  };
}

function asset(partial: Partial<Asset> & Pick<Asset, 'id' | 'name' | 'kind'>, at: number): Asset {
  return {
    source: 'reference',
    tags: ['demo-seed'],
    favorite: false,
    archived: false,
    createdAt: at,
    updatedAt: at,
    demoSeed: true,
    ...partial,
  };
}

function activity(id: string, type: string, label: string, createdAt: number, incidentId?: string): ActivityEvent {
  return { id, type, label: `[DEMO] ${label}`, incidentId, createdAt, demoSeed: true };
}

export function createDemoSeedWorkspace(at: number = Date.now()): WorkspaceState {
  const sampleId = DEMO_SAMPLE_INCIDENT_ID;
  const launchId = 'demo-incident-neon-orchard';
  const relayId = 'demo-incident-workflow-relay';
  const posterId = 'demo-incident-midnight-posters';

  const launchPileId = 'demo-pile-launch-table';
  const systemsPileId = 'demo-pile-systems-shelf';
  const visualPileId = 'demo-pile-visual-noise';

  const incidents: Incident[] = [
    incident({
      id: sampleId,
      name: 'Signal Garden — Demo Project',
      kind: 'DEMO PROJECT / INTERACTIVE SAMPLE',
      tagline: 'A tiny signal visualizer you can open, read, and run in the browser preview.',
      description: 'Seeded sample project for the xFactor.OS web demo. Its files live in the Sample Project view: README, HTML shell, CSS, the garden animation engine, and release notes. The demo preview runs only this self-contained sample in a sandbox. Real project execution belongs to the desktop Workbench.',
      nextMove: 'Open the Sample Project, click through src/garden.js, then run the preview.',
      heat: 88,
      open: 2,
      done: 1,
      status: 'LIVE',
      priority: 'HIGH',
      tags: ['demo-seed', 'sample-project', 'interactive', 'canvas'],
      pileIds: [launchPileId, systemsPileId],
      relatedIncidentIds: [launchId, relayId],
    }, at - 3 * DAY),
    incident({
      id: launchId,
      name: 'Neon Orchard Launch',
      kind: 'DEMO / RELEASE',
      tagline: 'A fictional release table for artwork, copy, and launch checks.',
      description: 'Seeded demo Incident showing how a launch gathers tasks, references, and next moves in one place. Nothing here describes a real customer, sale, or release date.',
      nextMove: 'Pick the final poster crop and write the release note from the checklist.',
      heat: 74,
      open: 3,
      done: 1,
      status: 'FERAL',
      priority: 'HIGH',
      tags: ['demo-seed', 'launch', 'artwork', 'copy'],
      pileIds: [launchPileId, visualPileId],
      relatedIncidentIds: [sampleId, posterId],
    }, at - 2 * DAY),
    incident({
      id: relayId,
      name: 'Workflow Relay Audit',
      kind: 'DEMO / SYSTEMS',
      tagline: 'Map the handoffs before automating anything.',
      description: 'Seeded demo Incident for a systems review: capture the current handoffs, mark the fragile ones, and only then decide what deserves automation. It shows Signal routing and Tape history without pretending to be client work.',
      nextMove: 'Mark every handoff that depends on one person remembering to send a message.',
      heat: 61,
      open: 3,
      done: 1,
      status: 'LIVE',
      priority: 'MEDIUM',
      tags: ['demo-seed', 'workflow', 'systems', 'audit'],
      pileIds: [systemsPileId],
      relatedIncidentIds: [sampleId],
    }, at - 26 * HOUR),
    incident({
      id: posterId,
      name: 'Midnight Poster Series',
      kind: 'DEMO / DESIGN',
      tagline: 'Three posters, one visual system, no final crop yet.',
      description: 'Seeded demo Incident for visual work. The full Design Lab is desktop-only in this demo, so this Incident shows the surrounding organization: references in the Vault, decisions in Signal, and history on Tape.',
      nextMove: 'Choose the crop that still reads at thumbnail size.',
      heat: 57,
      open: 2,
      done: 1,
      status: 'DORMANT',
      priority: 'MEDIUM',
      tags: ['demo-seed', 'poster', 'visual-system'],
      pileIds: [visualPileId],
      relatedIncidentIds: [launchId],
    }, at - 8 * HOUR),
  ];

  const piles: Pile[] = [
    { id: launchPileId, name: 'Launch Table', stamp: 'DEMO PILE', collapsed: false, createdAt: at - 2 * DAY, updatedAt: at - 5 * HOUR, demoSeed: true },
    { id: systemsPileId, name: 'Systems Shelf', stamp: 'DEMO PILE', collapsed: false, createdAt: at - 26 * HOUR, updatedAt: at - 4 * HOUR, demoSeed: true },
    { id: visualPileId, name: 'Visual Noise', stamp: 'DEMO PILE', collapsed: true, createdAt: at - 8 * HOUR, updatedAt: at - 2 * HOUR, demoSeed: true },
  ];

  const signals: Signal[] = [
    signal({ id: 'demo-signal-garden-run', text: 'Run the Signal Garden preview and plant blooms across the canvas.', type: 'task', incidentId: sampleId, pinned: true, dueAt: at + DAY }, at - 5 * HOUR),
    signal({ id: 'demo-signal-garden-read-engine', text: 'Read src/garden.js: seeded random blooms, tempo pulse, pointer planting.', type: 'note', incidentId: sampleId }, at - 4 * HOUR),
    signal({ id: 'demo-signal-garden-still', text: 'Capture a still frame for the sample project card.', type: 'task', incidentId: sampleId }, at - 3 * HOUR),
    signal({ id: 'demo-signal-garden-controls', text: 'Tempo, density, and hue controls verified in the sample checklist.', type: 'task', incidentId: sampleId, done: true, completedAt: at - 2 * HOUR }, at - DAY),
    signal({ id: 'demo-signal-launch-crop', text: 'Choose the final Neon Orchard poster crop at thumbnail size.', type: 'task', incidentId: launchId, pinned: true, dueAt: at + 2 * DAY }, at - 7 * HOUR),
    signal({ id: 'demo-signal-launch-note', text: 'Release note draft: what changed, what to try first, what is still rough.', type: 'note', incidentId: launchId }, at - 6 * HOUR),
    signal({ id: 'demo-signal-launch-links', text: 'Check every launch link from a logged-out browser before calling it ready.', type: 'task', incidentId: launchId }, at - 5 * HOUR),
    signal({ id: 'demo-signal-launch-palette', text: 'Palette locked: hot pink signal, cyan wire, black orchard floor.', type: 'note', incidentId: launchId, done: true, completedAt: at - DAY }, at - 2 * DAY),
    signal({ id: 'demo-signal-relay-handoffs', text: 'List each handoff with sender, receiver, trigger, and failure mode.', type: 'task', incidentId: relayId, dueAt: at + DAY }, at - 9 * HOUR),
    signal({ id: 'demo-signal-relay-fragile', text: 'Fragile point: the audit depends on one person remembering the Friday export.', type: 'spark', incidentId: relayId, pinned: true }, at - 8 * HOUR),
    signal({ id: 'demo-signal-relay-automation', text: 'Automation candidate only after the manual path is written down.', type: 'note', incidentId: relayId }, at - 7 * HOUR),
    signal({ id: 'demo-signal-relay-inventory', text: 'Inventory of recurring handoffs drafted.', type: 'task', incidentId: relayId, done: true, completedAt: at - 3 * HOUR }, at - 26 * HOUR),
    signal({ id: 'demo-signal-poster-thumbnail', text: 'Print the three poster crops at thumbnail size and pick the survivor.', type: 'task', incidentId: posterId }, at - 6 * HOUR),
    signal({ id: 'demo-signal-poster-type', text: 'Type test: condensed headline survives the crop; the wide cut does not.', type: 'note', incidentId: posterId }, at - 5 * HOUR),
    signal({ id: 'demo-signal-poster-grid', text: 'Grid and margins matched across the series.', type: 'task', incidentId: posterId, done: true, completedAt: at - HOUR }, at - 8 * HOUR),
    signal({ id: 'demo-signal-planetx-link', text: 'planet.X studio home — the world this demo belongs to.', type: 'link' }, at - 90 * 60 * 1000),
  ];

  const sampleAssets = DEMO_SAMPLE_FILES.map((file, index) => asset({
    id: `demo-asset-sample-${index + 1}`,
    name: `signal-garden/${file.path}`,
    kind: 'code',
    incidentId: sampleId,
    tags: ['demo-seed', 'sample-project', 'signal-garden', file.language.toLowerCase()],
    favorite: file.path === 'src/garden.js',
  }, at - (3 * DAY - index * HOUR)));

  const assets: Asset[] = [
    ...sampleAssets,
    asset({
      id: 'demo-asset-release-checklist',
      name: 'Demo release checklist — Neon Orchard',
      kind: 'document',
      incidentId: launchId,
      tags: ['demo-seed', 'checklist', 'launch'],
    }, at - 6 * HOUR),
    asset({
      id: 'demo-asset-palette-note',
      name: 'Demo palette note — hot pink / cyan wire / black floor',
      kind: 'document',
      incidentId: posterId,
      tags: ['demo-seed', 'palette', 'visual-system'],
    }, at - 5 * HOUR),
    asset({
      id: 'demo-asset-handoff-map',
      name: 'Demo handoff map — sender / receiver / trigger / failure mode',
      kind: 'document',
      incidentId: relayId,
      tags: ['demo-seed', 'workflow', 'handoff-map'],
    }, at - 4 * HOUR),
    asset({
      id: 'demo-asset-dreamworld-link',
      name: 'Dreamworld — planet.X world reference',
      kind: 'link',
      uri: 'https://dreamworld.planet-x.co',
      incidentId: launchId,
      tags: ['demo-seed', 'planet-x', 'reference'],
    }, at - 2 * HOUR),
  ];

  const positions: Record<string, Position> = {
    [sampleId]: { x: 6, y: 10, rotation: -1.2 },
    [launchId]: { x: 56, y: 8, rotation: 1.1 },
    [relayId]: { x: 8, y: 56, rotation: 0.8 },
    [posterId]: { x: 58, y: 54, rotation: -0.7 },
  };

  const savedLayouts: SavedLayout[] = [{
    id: 'demo-layout-seeded-floor',
    name: 'Demo floor arrangement',
    positions,
    createdAt: at - DAY,
    updatedAt: at - DAY,
    demoSeed: true,
  }];

  const spatialBundles: SpatialBundle[] = [{
    id: 'demo-bundle-signal-garden',
    name: 'Signal Garden demo bundle',
    color: '#ff2aa3',
    material: 'plasma',
    members: [
      { kind: 'incident', id: sampleId },
      { kind: 'signal', id: 'demo-signal-garden-run' },
      { kind: 'asset', id: 'demo-asset-sample-4' },
    ],
    pileId: launchPileId,
    createdAt: at - DAY,
    updatedAt: at - DAY,
    demoSeed: true,
  }];

  const activityEvents: ActivityEvent[] = [
    activity('demo-activity-seeded', 'demo', 'Demo workspace seeded with labeled sample data', at - 30 * 60 * 1000),
    activity('demo-activity-sample-ready', 'incident', 'Signal Garden sample project ready to open and run', at - HOUR, sampleId),
    activity('demo-activity-poster-grid', 'signal', 'Poster grid and margins matched across the series', at - HOUR, posterId),
    activity('demo-activity-relay-inventory', 'signal', 'Workflow handoff inventory drafted', at - 3 * HOUR, relayId),
    activity('demo-activity-launch-palette', 'signal', 'Neon Orchard palette locked', at - DAY, launchId),
    activity('demo-activity-garden-controls', 'signal', 'Signal Garden controls verified', at - 2 * HOUR, sampleId),
  ].sort((a, b) => b.createdAt - a.createdAt);

  return {
    schemaVersion: 2,
    updatedAt: at,
    incidents,
    piles,
    signals,
    assets,
    activity: activityEvents,
    positions,
    savedLayouts,
    spatialBundles,
    tombstones: [],
    selectedIncidentId: sampleId,
    demoWorkspace: true,
    demoSeedVersion: DEMO_SEED_VERSION,
  };
}

export const DEMO_SEED_SUMMARY = {
  incidents: 4,
  piles: 3,
  signals: 16,
  assets: 9,
  activity: 6,
  layouts: 1,
  bundles: 1,
} as const;

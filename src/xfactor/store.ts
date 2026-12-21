import type { ActivityEvent, Asset, AssetSource, Incident, IncidentPriority, IncidentStatus, Pile, Position, SavedLayout, Signal, SignalType, SpatialBundle, SpatialEntityKind, Tombstone, TombstoneKind, WindowRect, WorkspaceState } from './domain';

export const WORKSPACE_STORAGE_KEY = 'xfactor-os-workspace-v2';
const KEY = WORKSPACE_STORAGE_KEY;
const LEGACY_SHARDS = 'xfactor-chaos-deck-v1';
const LEGACY_CAPTURES = 'xfactor-chaos-captures-v1';

const now = () => Date.now();
const uid = () => crypto.randomUUID();
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const bool = (value: unknown, fallback = false) => typeof value === 'boolean' ? value : fallback;
const stringArray = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const status = (value: unknown): IncidentStatus => value === 'LIVE' || value === 'FERAL' || value === 'DORMANT' || value === 'BREACH' ? value : 'FERAL';
const priority = (value: unknown): IncidentPriority => value === 'LOW' || value === 'MEDIUM' || value === 'HIGH' || value === 'CRITICAL' ? value : 'MEDIUM';
const signalType = (value: unknown): SignalType => value === 'task' || value === 'note' || value === 'link' || value === 'spark' ? value : 'spark';
const assetKind = (value: unknown): Asset['kind'] => value === 'image' || value === 'audio' || value === 'video' || value === 'document' || value === 'code' || value === 'link' || value === 'studio' || value === 'other' ? value : 'other';
const assetSource = (value: unknown): AssetSource => value === 'file' || value === 'studio' || value === 'reference' ? value : 'reference';

/**
 * Resolve a soft-delete marker against the entity clock. A `deletedAt`
 * survives only while the entity has not been edited after it; an edit
 * after trashing is a restore, so the marker clears. The entity clock
 * never sits before its own deletion time.
 */
function resolveDeletedAt(value: unknown, updatedAt: number): { deletedAt?: number; updatedAt: number } {
  const deletedAt = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
  if (deletedAt === undefined) return { updatedAt };
  if (updatedAt > deletedAt) return { updatedAt };
  return { deletedAt, updatedAt: deletedAt };
}

export const CURRENT_SCHEMA_VERSION = 2;
export const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
/** Trash retention (M1): soft-deleted entities auto-purge after 30 days. */
export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
/** Tape activity cap (M2): lowered from 5,000; older history is exportable from Tape. */
export const ACTIVITY_CAP = 1000;
/** Repeated incident edits within this window coalesce into one Tape event (M2). */
export const ACTIVITY_EDIT_SESSION_MS = 5 * 60 * 1000;
export const QUARANTINE_PREFIX = `${KEY}.corrupt-`;
const QUARANTINE_DISMISSED_KEY = `${KEY}.quarantine-dismissed`;

/**
 * Schema migration registry. Each entry migrates a payload FROM its key
 * version TO the next. The v2 -> v3 entry is a registered no-op stub: when
 * CURRENT_SCHEMA_VERSION becomes 3, real v3 migrations land here and old
 * payloads migrate instead of hitting the corrupt-workspace path.
 */
export const WORKSPACE_MIGRATIONS: Record<number, (value: Record<string, unknown>) => Record<string, unknown>> = {
  1: value => ({ ...value, schemaVersion: 2 }),
  2: value => ({ ...value }),
};

/** Migrate a parsed payload up to CURRENT_SCHEMA_VERSION, or null if it has no usable version. */
export function migrateWorkspacePayload(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  // A payload with no numeric schema version is not a known workspace
  // shape; it must fail validation (and quarantine on load), not be
  // silently treated as v1 and normalized into an empty workspace.
  if (typeof value.schemaVersion !== 'number') return null;
  let version = value.schemaVersion;
  let current: Record<string, unknown> = value;
  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = WORKSPACE_MIGRATIONS[version];
    if (!migrate) return null;
    current = migrate(current);
    version += 1;
  }
  return current;
}

export function freshWorkspace(): WorkspaceState {
  return {
    schemaVersion:2,
    updatedAt:now(),
    incidents:[],
    piles:[],
    signals:[],
    assets:[],
    activity:[],
    positions:{},
    savedLayouts:[],
    spatialBundles:[],
    tombstones:[],
    selectedIncidentId:undefined,
  };
}

function normalizeIncident(value: unknown): Incident | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const createdAt = finite(value.createdAt, now());
  const { deletedAt, updatedAt } = resolveDeletedAt(value.deletedAt, finite(value.updatedAt, createdAt));
  return {
    id:value.id,
    name:text(value.name,'UNNAMED INCIDENT').slice(0,240),
    kind:text(value.kind,'NEW / UNKNOWN').slice(0,160),
    tagline:text(value.tagline,'').slice(0,500),
    description:text(value.description,'').slice(0,12000),
    nextMove:text(value.nextMove,'').slice(0,1200),
    heat:Math.max(0,Math.min(100,finite(value.heat,50))),
    heatOverride:typeof value.heatOverride === 'number' && Number.isFinite(value.heatOverride) ? Math.max(0,Math.min(100,value.heatOverride)) : undefined,
    open:Math.max(0,Math.floor(finite(value.open,0))),
    done:Math.max(0,Math.floor(finite(value.done,0))),
    status:status(value.status),
    priority:priority(value.priority),
    tags:stringArray(value.tags).slice(0,100),
    pileIds:stringArray(value.pileIds).slice(0,100),
    relatedIncidentIds:stringArray(value.relatedIncidentIds).slice(0,200),
    archived:bool(value.archived),
    createdAt,
    updatedAt,
    deletedAt,
    demoSeed:bool(value.demoSeed) || undefined,
  };
}

function normalizePile(value: unknown): Pile | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const createdAt = finite(value.createdAt,now());
  const { deletedAt, updatedAt } = resolveDeletedAt(value.deletedAt, finite(value.updatedAt,createdAt));
  return { id:value.id, name:text(value.name,'NEW PILE').slice(0,240), stamp:text(value.stamp,'CONTROLLED MESS').slice(0,160), collapsed:bool(value.collapsed), createdAt, updatedAt, deletedAt, demoSeed:bool(value.demoSeed) || undefined };
}

const tombstoneKind = (value: unknown): TombstoneKind | null => value === 'incident' || value === 'signal' || value === 'asset' || value === 'pile' || value === 'layout' ? value : null;
function normalizeTombstone(value: unknown): Tombstone | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const kind = tombstoneKind(value.kind);
  if (!kind) return null;
  return { kind, id:value.id, deletedAt:finite(value.deletedAt,now()) };
}

/** Drop tombstones older than the 90-day retention window; keep the newest per entity. */
export function pruneTombstones(tombstones: Tombstone[], at: number = now()): Tombstone[] {
  const newest = new Map<string, Tombstone>();
  for (const tombstone of tombstones) {
    if (at - tombstone.deletedAt > TOMBSTONE_RETENTION_MS) continue;
    const key = `${tombstone.kind}:${tombstone.id}`;
    const existing = newest.get(key);
    if (!existing || tombstone.deletedAt > existing.deletedAt) newest.set(key, tombstone);
  }
  return [...newest.values()].sort((a,b)=>b.deletedAt-a.deletedAt).slice(0,1000);
}

function normalizeSignal(value: unknown): Signal | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const createdAt=finite(value.createdAt,now());
  const { deletedAt, updatedAt } = resolveDeletedAt(value.deletedAt, finite(value.updatedAt,createdAt));
  const done=bool(value.done);
  return { id:value.id, text:text(value.text).slice(0,10000), type:signalType(value.type), incidentId:typeof value.incidentId === 'string' ? value.incidentId : undefined, pinned:bool(value.pinned), done, completedAt:done && typeof value.completedAt === 'number' && Number.isFinite(value.completedAt) ? value.completedAt : undefined, dueAt:typeof value.dueAt === 'number' && Number.isFinite(value.dueAt) && value.dueAt > 0 ? value.dueAt : undefined, createdAt, updatedAt, deletedAt, demoSeed:bool(value.demoSeed) || undefined };
}

function normalizeAsset(value: unknown): Asset | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const createdAt=finite(value.createdAt,now());
  const { deletedAt, updatedAt } = resolveDeletedAt(value.deletedAt, finite(value.updatedAt,createdAt));
  return {
    id:value.id,
    name:text(value.name,'UNTITLED ASSET').slice(0,500),
    kind:assetKind(value.kind),
    source:assetSource(value.source),
    uri:typeof value.uri === 'string' ? value.uri.slice(0,5000) : undefined,
    blobKey:typeof value.blobKey === 'string' ? value.blobKey.slice(0,500) : undefined,
    mime:typeof value.mime === 'string' ? value.mime.slice(0,240) : undefined,
    size:Math.max(0,finite(value.size,0)) || undefined,
    incidentId:typeof value.incidentId === 'string' ? value.incidentId : undefined,
    tags:stringArray(value.tags).slice(0,100),
    favorite:bool(value.favorite),
    archived:bool(value.archived),
    createdAt,
    updatedAt,
    deletedAt,
    demoSeed:bool(value.demoSeed) || undefined,
  };
}

const trashEntityKind = (value: unknown): ActivityEvent['entityKind'] =>
  value === 'incident' || value === 'pile' || value === 'signal' || value === 'asset' || value === 'layout' ? value : undefined;

function normalizeActivity(value: unknown): ActivityEvent | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const editCount = Math.floor(finite(value.editCount, 0));
  return {
    id:value.id,
    type:text(value.type,'event').slice(0,100),
    label:text(value.label,'Activity').slice(0,1000),
    incidentId:typeof value.incidentId === 'string' ? value.incidentId : undefined,
    createdAt:finite(value.createdAt,now()),
    entityKind:trashEntityKind(value.entityKind),
    entityId:typeof value.entityId === 'string' ? value.entityId.slice(0,200) : undefined,
    editCount:editCount > 1 ? Math.min(editCount, 100000) : undefined,
    demoSeed:bool(value.demoSeed) || undefined,
  };
}

function normalizePosition(value: unknown): Position | null {
  if (!isRecord(value)) return null;
  return { x:Math.max(0,Math.min(100,finite(value.x,20))), y:Math.max(0,Math.min(100,finite(value.y,20))), rotation:Math.max(-180,Math.min(180,finite(value.rotation,0))) };
}

const fallbackFloorSlots: Array<Pick<Position,'x'|'y'>> = [
  {x:5,y:8},{x:58,y:8},{x:5,y:54},{x:58,y:54},{x:31,y:31},{x:72,y:31},{x:18,y:31},
];

function separateIdenticalPositions(incidents: Incident[], positions: Record<string,Position>): Record<string,Position> {
  const resolved: Record<string,Position> = {};
  const occupied = new Set<string>();
  const key = (position: Pick<Position,'x'|'y'>) => `${position.x.toFixed(3)}:${position.y.toFixed(3)}`;
  for (const incident of incidents) {
    const position = positions[incident.id];
    if (!position) continue;
    let next = {...position};
    if (occupied.has(key(next))) {
      const candidates = fallbackFloorSlots.filter(slot => !occupied.has(key(slot)));
      const existing = Object.values(resolved);
      const best = candidates
        .map(slot => ({slot, distance:Math.min(...existing.map(other => Math.hypot(slot.x-other.x,slot.y-other.y)))}))
        .sort((a,b) => b.distance-a.distance)[0]?.slot;
      if (best) next = {...next,x:best.x,y:best.y};
    }
    occupied.add(key(next));
    resolved[incident.id]=next;
  }
  return resolved;
}

function normalizeWindowRect(value: unknown): WindowRect | null {
  if (!isRecord(value)) return null;
  const w = finite(value.w, 0);
  const h = finite(value.h, 0);
  if (w <= 0 || h <= 0) return null;
  return {
    x: Math.max(0, Math.min(10000, finite(value.x, 0))),
    y: Math.max(0, Math.min(10000, finite(value.y, 0))),
    w: Math.max(240, Math.min(4000, w)),
    h: Math.max(180, Math.min(3000, h)),
  };
}

function normalizeLayout(value: unknown): SavedLayout | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const positions: Record<string,Position> = {};
  if (isRecord(value.positions)) for (const [id,pos] of Object.entries(value.positions)) { const clean=normalizePosition(pos); if(clean) positions[id]=clean; }
  const windows: Record<string,WindowRect> = {};
  if (isRecord(value.windows)) for (const [id,rect] of Object.entries(value.windows)) { const clean=normalizeWindowRect(rect); if(clean) windows[id]=clean; }
  const createdAt = finite(value.createdAt,now());
  const { deletedAt, updatedAt } = resolveDeletedAt(value.deletedAt, finite(value.updatedAt,createdAt));
  return { id:value.id, name:text(value.name,'SAVED LAYOUT').slice(0,240), positions, windows:Object.keys(windows).length ? windows : undefined, createdAt, updatedAt, deletedAt, demoSeed:bool(value.demoSeed) || undefined };
}

const spatialKind = (value: unknown): SpatialEntityKind | null => value === 'incident' || value === 'signal' || value === 'asset' || value === 'studio' ? value : null;
function normalizeSpatialBundle(value: unknown): SpatialBundle | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  const members = Array.isArray(value.members) ? value.members.flatMap(member => {
    if (!isRecord(member) || typeof member.id !== 'string' || !member.id) return [];
    const kind = spatialKind(member.kind);
    return kind ? [{kind,id:member.id}] : [];
  }).slice(0,300) : [];
  if (members.length < 2) return null;
  const material = value.material === 'crystal' || value.material === 'metal' || value.material === 'wood' || value.material === 'stone' || value.material === 'cloud' ? value.material : 'plasma';
  const createdAt = finite(value.createdAt, now());
  return {
    id:value.id,
    name:text(value.name,'SPATIAL BUNDLE').slice(0,240),
    color:/^#[0-9a-f]{6}$/i.test(text(value.color)) ? text(value.color) : '#ff2aa3',
    material,
    members,
    pileId:typeof value.pileId === 'string' ? value.pileId : undefined,
    createdAt,
    updatedAt:finite(value.updatedAt,createdAt),
    demoSeed:bool(value.demoSeed) || undefined,
  };
}

/** Return the newest meaningful timestamp represented by the workspace.
 * The explicit workspace clock covers mutations such as pile collapse or floor movement
 * that do not naturally update an entity timestamp. Legacy schema-v2 payloads still
 * get a useful clock from their timestamp-bearing entities. */
export function workspaceClock(state: WorkspaceState): number {
  return Math.max(
    0, state.updatedAt || 0,
    ...state.incidents.flatMap(item => [item.createdAt, item.updatedAt, item.deletedAt ?? 0]),
    ...state.piles.flatMap(item => [item.createdAt, item.updatedAt, item.deletedAt ?? 0]),
    ...state.signals.flatMap(item => [item.createdAt, item.updatedAt, item.deletedAt ?? 0]),
    ...state.assets.flatMap(item => [item.createdAt, item.updatedAt, item.deletedAt ?? 0]),
    ...state.activity.map(item => item.createdAt),
    ...state.savedLayouts.flatMap(item => [item.createdAt, item.updatedAt ?? 0, item.deletedAt ?? 0]),
    ...state.spatialBundles.flatMap(item => [item.createdAt,item.updatedAt]),
    ...(state.tombstones ?? []).map(item => item.deletedAt),
  );
}

/** Treat localStorage and cloud payloads as untrusted input. */
export function normalizeWorkspace(value: unknown): WorkspaceState | null {
  if (!isRecord(value) || value.schemaVersion !== 2) return null;
  const at = now();
  const parsedIncidents = (Array.isArray(value.incidents) ? value.incidents : []).map(normalizeIncident).filter((v): v is Incident => Boolean(v));
  const parsedPiles = (Array.isArray(value.piles) ? value.piles : []).map(normalizePile).filter((v): v is Pile => Boolean(v));
  const parsedSignals = (Array.isArray(value.signals) ? value.signals : []).map(normalizeSignal).filter((v): v is Signal => Boolean(v));
  const parsedAssets = (Array.isArray(value.assets) ? value.assets : []).map(normalizeAsset).filter((v): v is Asset => Boolean(v));
  const parsedLayouts = (Array.isArray(value.savedLayouts) ? value.savedLayouts : []).map(normalizeLayout).filter((v): v is SavedLayout => Boolean(v));
  const parsedTombstones = pruneTombstones((Array.isArray(value.tombstones) ? value.tombstones : []).map(normalizeTombstone).filter((v): v is Tombstone => Boolean(v)), at);
  const tombstoneFor = (kind: TombstoneKind, id: string) => parsedTombstones.find(t => t.kind === kind && t.id === id);

  // Permanent deletion wins over soft-delete: a tombstone newer than the
  // entity clock drops the entity outright (this is how a Trash purge on
  // one client propagates). Trash expiry (M1) converts an expired
  // soft-delete into a fresh tombstone so stale copies cannot resurrect it.
  const purgeTombstones: Tombstone[] = [];
  const keepEntity = <T extends { id: string; createdAt: number; updatedAt?: number; deletedAt?: number }>(kind: TombstoneKind, entity: T): boolean => {
    const tombstone = tombstoneFor(kind, entity.id);
    if (tombstone && (entity.updatedAt ?? entity.createdAt) <= tombstone.deletedAt) return false;
    if (entity.deletedAt !== undefined && at - entity.deletedAt > TRASH_RETENTION_MS) {
      purgeTombstones.push({ kind, id: entity.id, deletedAt: at });
      return false;
    }
    return true;
  };
  const incidents = parsedIncidents.filter(entity => keepEntity('incident', entity));
  const piles = parsedPiles.filter(entity => keepEntity('pile', entity));
  const signals = parsedSignals.filter(entity => keepEntity('signal', entity));
  const assets = parsedAssets.filter(entity => keepEntity('asset', entity));
  const savedLayouts = parsedLayouts.filter(entity => keepEntity('layout', entity));
  const tombstones = purgeTombstones.length ? pruneTombstones([...parsedTombstones, ...purgeTombstones], at) : parsedTombstones;

  // References resolve against every surviving entity, trashed or not:
  // a trashed incident keeps its relations, pile membership, signals, and
  // assets so Restore returns it byte-identical (M1).
  const incidentIds = new Set(incidents.map(i=>i.id));
  const pileIds = new Set(piles.map(p=>p.id));
  const cleanIncidents = incidents.map(i=>({...i,pileIds:i.pileIds.filter(id=>pileIds.has(id)),relatedIncidentIds:i.relatedIncidentIds.filter(id=>incidentIds.has(id)&&id!==i.id)}));
  const cleanSignals = signals.map(s=>({...s,incidentId:s.incidentId && incidentIds.has(s.incidentId) ? s.incidentId : undefined}));
  const cleanAssets = assets.map(a=>({...a,incidentId:a.incidentId && incidentIds.has(a.incidentId) ? a.incidentId : undefined}));
  const activity = (Array.isArray(value.activity) ? value.activity : []).map(normalizeActivity).filter((v): v is ActivityEvent => Boolean(v)).map(a=>({...a,incidentId:a.incidentId && incidentIds.has(a.incidentId) ? a.incidentId : undefined}));
  const positions: Record<string,Position> = {};
  if (isRecord(value.positions)) for (const [id,pos] of Object.entries(value.positions)) if (incidentIds.has(id)) { const clean=normalizePosition(pos); if(clean) positions[id]=clean; }
  const separatedPositions = separateIdenticalPositions(cleanIncidents,positions);
  const spatialBundles = (Array.isArray(value.spatialBundles) ? value.spatialBundles : []).map(normalizeSpatialBundle).filter((v): v is SpatialBundle => Boolean(v)).map(bundle => ({
    ...bundle,
    members: bundle.members.filter(member => member.kind === 'incident' ? incidentIds.has(member.id) : member.kind === 'signal' ? cleanSignals.some(signal => signal.id === member.id) : member.kind === 'asset' ? cleanAssets.some(asset => asset.id === member.id) : true),
    pileId: bundle.pileId && pileIds.has(bundle.pileId) ? bundle.pileId : undefined,
  })).filter(bundle => bundle.members.length >= 2);
  const liveIncidentIds = new Set(cleanIncidents.filter(i => i.deletedAt === undefined).map(i=>i.id));
  const updatedAt = Math.max(
    0, finite(value.updatedAt, 0),
    ...cleanIncidents.flatMap(item => [item.createdAt, item.updatedAt]),
    ...piles.flatMap(item => [item.createdAt, item.updatedAt]),
    ...cleanSignals.flatMap(item => [item.createdAt, item.updatedAt]),
    ...cleanAssets.flatMap(item => [item.createdAt, item.updatedAt]),
    ...activity.map(item => item.createdAt),
    ...savedLayouts.flatMap(item => [item.createdAt, item.updatedAt ?? 0]),
    ...spatialBundles.flatMap(item => [item.createdAt,item.updatedAt]),
    ...tombstones.map(item => item.deletedAt),
  );
  return {
    schemaVersion:2,
    updatedAt,
    incidents:cleanIncidents,
    piles,
    signals:cleanSignals,
    assets:cleanAssets,
    activity:activity.slice(0,ACTIVITY_CAP),
    positions:separatedPositions,
    savedLayouts:savedLayouts.slice(0,50),
    spatialBundles:spatialBundles.slice(0,200),
    tombstones,
    selectedIncidentId:typeof value.selectedIncidentId === 'string' && liveIncidentIds.has(value.selectedIncidentId) ? value.selectedIncidentId : undefined,
    demoWorkspace:bool(value.demoWorkspace) || undefined,
    demoSeedVersion:typeof value.demoSeedVersion === 'number' && Number.isFinite(value.demoSeedVersion) ? Math.max(0,Math.floor(value.demoSeedVersion)) : undefined,
  };
}

function migrateLegacy(): WorkspaceState | null {
  try {
    const rawShards = localStorage.getItem(LEGACY_SHARDS);
    const rawCaptures = localStorage.getItem(LEGACY_CAPTURES);
    if (!rawShards && !rawCaptures) return null;
    const base = freshWorkspace();
    if (rawShards) {
      const shards = JSON.parse(rawShards) as Array<unknown>;
      if (Array.isArray(shards)) {
        base.incidents = shards.map(s=>normalizeIncident(isRecord(s)?{...s,pileIds:[],relatedIncidentIds:[],createdAt:now(),updatedAt:now()}:s)).filter((v):v is Incident=>Boolean(v));
        const validIds=new Set(base.incidents.map(i=>i.id));
        base.positions = Object.fromEntries(shards.flatMap(s=>isRecord(s)&&typeof s.id==='string'&&validIds.has(s.id)?[[s.id,normalizePosition({x:s.x,y:s.y,rotation:s.rotation})??{x:20,y:20,rotation:0}]]:[]));
      }
    }
    if (rawCaptures) {
      const captures=JSON.parse(rawCaptures) as Array<unknown>;
      if(Array.isArray(captures)) base.signals=captures.map(c=>normalizeSignal(isRecord(c)?{...c,createdAt:c.ts??now(),updatedAt:c.ts??now(),pinned:false,done:false}:c)).filter((v):v is Signal=>Boolean(v));
    }
    return base;
  } catch { return null; }
}

/**
 * Lenient normalization for recovery: coerce a damaged-but-parseable payload
 * into the current schema shape (missing arrays become empty, the schema
 * version is stamped current) and then run the strict normalizer. Used by
 * the quarantine "Attempt restore" action — never on the normal load path.
 */
export function normalizeWorkspaceLenient(value: unknown): WorkspaceState | null {
  if (!isRecord(value)) return null;
  const coerced: Record<string, unknown> = {
    ...value,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    incidents: Array.isArray(value.incidents) ? value.incidents : [],
    piles: Array.isArray(value.piles) ? value.piles : [],
    signals: Array.isArray(value.signals) ? value.signals : [],
    assets: Array.isArray(value.assets) ? value.assets : [],
    activity: Array.isArray(value.activity) ? value.activity : [],
    positions: isRecord(value.positions) ? value.positions : {},
    savedLayouts: Array.isArray(value.savedLayouts) ? value.savedLayouts : [],
    spatialBundles: Array.isArray(value.spatialBundles) ? value.spatialBundles : [],
    tombstones: Array.isArray(value.tombstones) ? value.tombstones : [],
  };
  return normalizeWorkspace(coerced);
}

export interface WorkspaceRecovery {
  /** localStorage key holding the quarantined raw payload, or null if the quarantine write itself failed (raw is still carried here). */
  quarantineKey: string | null;
  raw: string;
  reason: 'parse' | 'schema' | 'previous';
}

export interface LoadedWorkspace {
  workspace: WorkspaceState;
  recovery?: WorkspaceRecovery;
}

function writeQuarantine(raw: string): string | null {
  const key = `${QUARANTINE_PREFIX}${now()}`;
  try {
    localStorage.setItem(key, raw);
    return localStorage.getItem(key) === raw ? key : null;
  } catch {
    return null;
  }
}

function latestQuarantineKey(): string | null {
  try {
    let latest: string | null = null;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      // Quarantine keys are prefix + numeric timestamp; anything else under
      // the prefix (e.g. bookkeeping keys) is not a quarantine.
      if (key && key.startsWith(QUARANTINE_PREFIX) && /^\d+$/.test(key.slice(QUARANTINE_PREFIX.length)) && (!latest || key > latest)) latest = key;
    }
    return latest;
  } catch {
    return null;
  }
}

export function getQuarantineRaw(quarantineKey: string): string | null {
  try { return localStorage.getItem(quarantineKey); } catch { return null; }
}

/** Hide the recovery banner for this quarantine without deleting the quarantined data. */
export function dismissQuarantine(quarantineKey: string | null): void {
  if (!quarantineKey) return;
  try { localStorage.setItem(QUARANTINE_DISMISSED_KEY, quarantineKey); } catch { /* banner may reappear; data is safe either way */ }
}

function pendingRecovery(): WorkspaceRecovery | undefined {
  const key = latestQuarantineKey();
  if (!key) return undefined;
  try {
    if (localStorage.getItem(QUARANTINE_DISMISSED_KEY) === key) return undefined;
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : { quarantineKey: key, raw, reason: 'previous' };
  } catch {
    return undefined;
  }
}

/**
 * Load the workspace, quarantining a corrupt payload instead of silently
 * replacing it. The raw bytes are copied verbatim to
 * `xfactor-os-workspace-v2.corrupt-<timestamp>` BEFORE any fresh workspace
 * exists, so the mount-time save can never destroy the only copy. If the
 * quarantine write itself fails, the raw payload is still returned in
 * `recovery.raw` so the UI can offer an export from memory.
 */
export function loadWorkspaceWithRecovery(): LoadedWorkspace {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage unavailable; fresh below */ }
  if (raw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const quarantineKey = writeQuarantine(raw);
      return { workspace: freshWorkspace(), recovery: { quarantineKey, raw, reason: 'parse' } };
    }
    const clean = normalizeWorkspace(migrateWorkspacePayload(parsed) ?? parsed);
    if (clean) return { workspace: clean, recovery: pendingRecovery() };
    const quarantineKey = writeQuarantine(raw);
    return { workspace: freshWorkspace(), recovery: { quarantineKey, raw, reason: 'schema' } };
  }
  const migrated = migrateLegacy();
  if (migrated) { saveWorkspace(migrated); return { workspace: migrated, recovery: pendingRecovery() }; }
  return { workspace: freshWorkspace(), recovery: pendingRecovery() };
}

export function loadWorkspace(): WorkspaceState {
  return loadWorkspaceWithRecovery().workspace;
}

export function saveWorkspace(state: WorkspaceState): boolean {
  try {
    const clean=normalizeWorkspace(state);
    localStorage.setItem(KEY, JSON.stringify(clean ?? state));
    return true;
  } catch (error) { console.error('xFactor.OS persistence failed', error); return false; }
}

export function exportWorkspace(state: WorkspaceState): string {
  return JSON.stringify({exportedAt:new Date().toISOString(),product:'xFactor.OS',workspace:normalizeWorkspace(state) ?? state},null,2);
}

export function importWorkspace(raw: string): WorkspaceState | null {
  try {
    const parsed=JSON.parse(raw) as unknown;
    const payload = isRecord(parsed) && 'workspace' in parsed ? parsed.workspace : parsed;
    return normalizeWorkspace(migrateWorkspacePayload(payload) ?? payload);
  } catch { return null; }
}

export interface ActivityEventOptions {
  entityKind?: ActivityEvent['entityKind'];
  entityId?: string;
  editCount?: number;
}

export function event(type:string,label:string,incidentId?:string,options:ActivityEventOptions={}): ActivityEvent {
  return {id:uid(),type,label,incidentId,createdAt:now(),entityKind:options.entityKind,entityId:options.entityId,editCount:options.editCount};
}

/**
 * Coalesce repeated incident edits into one Tape event per editing
 * session (M2). The newest event opens the session; further edits to the
 * same incident within ACTIVITY_EDIT_SESSION_MS update that event's
 * timestamp and edit count instead of appending per-keystroke noise.
 * Any other newest event (or an expired session) starts a fresh event.
 */
export function appendCoalescedIncidentEdit(activity: ActivityEvent[], incidentId: string, at: number = now()): ActivityEvent[] {
  const head = activity[0];
  if (head && head.type === 'incident' && head.label === 'Updated incident' && head.incidentId === incidentId && at - head.createdAt <= ACTIVITY_EDIT_SESSION_MS) {
    const updated: ActivityEvent = { ...head, createdAt: at, editCount: (head.editCount ?? 1) + 1 };
    return [updated, ...activity.slice(1)].slice(0, ACTIVITY_CAP);
  }
  return [{ id: uid(), type: 'incident', label: 'Updated incident', incidentId, createdAt: at }, ...activity].slice(0, ACTIVITY_CAP);
}

export function newIncident(name='UNNAMED INCIDENT'): Incident { return {id:uid(),name,kind:'NEW / UNKNOWN',tagline:'It exists now. Figure out what it wants.',description:'',nextMove:'',heat:50,open:0,done:0,status:'FERAL',priority:'MEDIUM',tags:['new'],pileIds:[],relatedIncidentIds:[],archived:false,createdAt:now(),updatedAt:now()}; }
export function newPile(name='NEW PILE'): Pile { const ts=now(); return {id:uid(),name,stamp:'CONTROLLED MESS',collapsed:false,createdAt:ts,updatedAt:ts}; }
export function newSignal(textValue:string,type:SignalType='spark',incidentId?:string,dueAt?:number): Signal { const ts=now(); return {id:uid(),text:textValue,type,incidentId,pinned:false,done:false,dueAt,createdAt:ts,updatedAt:ts}; }
export function newAsset(name:string, kind:Asset['kind']='other', uri?:string, incidentId?:string, source:AssetSource='reference'): Asset { const ts=now(); return {id:uid(),name,kind,source,uri,incidentId,tags:[],favorite:false,archived:false,createdAt:ts,updatedAt:ts}; }
export function newLayout(name:string, positions:Record<string,Position>, windows?:Record<string,WindowRect>): SavedLayout { const ts=now(); const clone=<T,>(value:T):T=>typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)) as T; return {id:uid(),name,positions:clone(positions),windows:windows&&Object.keys(windows).length?clone(windows):undefined,createdAt:ts,updatedAt:ts}; }

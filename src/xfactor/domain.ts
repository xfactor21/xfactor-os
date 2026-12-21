export type IncidentStatus = 'LIVE' | 'FERAL' | 'DORMANT' | 'BREACH';
export type IncidentPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SignalType = 'spark' | 'task' | 'note' | 'link';
export type AssetKind = 'image' | 'audio' | 'video' | 'document' | 'code' | 'link' | 'studio' | 'other';
export type AssetSource = 'reference' | 'file' | 'studio';
export type SpatialEntityKind = 'incident' | 'signal' | 'asset' | 'studio';

export interface SpatialMember { kind: SpatialEntityKind; id: string; }
export interface SpatialBundle {
  id: string;
  name: string;
  color: string;
  material: 'plasma' | 'crystal' | 'metal' | 'wood' | 'stone' | 'cloud';
  members: SpatialMember[];
  pileId?: string;
  createdAt: number;
  updatedAt: number;
  demoSeed?: boolean;
}

export interface Position { x: number; y: number; rotation: number; }

export interface Incident {
  id: string;
  name: string;
  kind: string;
  tagline: string;
  description: string;
  nextMove: string;
  heat: number;
  /** Manual heat override (P8): when set, it replaces the derived heat until cleared. */
  heatOverride?: number;
  open: number;
  done: number;
  status: IncidentStatus;
  priority: IncidentPriority;
  tags: string[];
  pileIds: string[];
  relatedIncidentIds: string[];
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  /** Soft-delete marker (M1): set when the entity is in Trash. Lists filter it out; restore clears it. */
  deletedAt?: number;
  /** Seeded web-demo content. Content/existence are reset-only in the demo; reversible play state may change. */
  demoSeed?: boolean;
}

export interface Pile {
  id: string;
  name: string;
  stamp: string;
  collapsed: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  demoSeed?: boolean;
}

export type TombstoneKind = 'incident' | 'signal' | 'asset' | 'pile' | 'layout';

/**
 * A deletion marker. Per-entity merge (sync + cross-tab) uses tombstones so
 * a delete on one client is not resurrected by a stale copy on another.
 * Tombstones older than 90 days are pruned on load.
 */
export interface Tombstone {
  kind: TombstoneKind;
  id: string;
  deletedAt: number;
}

export interface Signal {
  id: string;
  text: string;
  type: SignalType;
  incidentId?: string;
  pinned: boolean;
  done: boolean;
  /** When a task was marked done (M4 metric); cleared when reopened. */
  completedAt?: number;
  /** Task due date (Phase 4, Command Deck 2.0 `task … due <day>`); end-of-day timestamp. */
  dueAt?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  demoSeed?: boolean;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  source: AssetSource;
  uri?: string;
  blobKey?: string;
  mime?: string;
  size?: number;
  incidentId?: string;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  demoSeed?: boolean;
}

export type TrashEntityKind = 'incident' | 'pile' | 'signal' | 'asset' | 'layout';

export interface ActivityEvent {
  id: string;
  type: string;
  label: string;
  incidentId?: string;
  createdAt: number;
  /** Entity a destructive/restore action refers to; lets Tape offer Restore (M1). */
  entityKind?: TrashEntityKind;
  entityId?: string;
  /** Coalesced edit count for repeated incident edits in one session (M2). */
  editCount?: number;
  demoSeed?: boolean;
}

/** Floating-window rectangle in CSS pixels, relative to the main area (Phase 4 windowed mode). */
export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SavedLayout {
  id: string;
  name: string;
  positions: Record<string, Position>;
  /** Windowed-mode rects per incident id, captured with the layout (Phase 4). */
  windows?: Record<string, WindowRect>;
  createdAt: number;
  updatedAt?: number;
  deletedAt?: number;
  demoSeed?: boolean;
}

export interface WorkspaceState {
  schemaVersion: 2;
  /** Monotonic-enough wall-clock timestamp for whole-workspace conflict resolution. */
  updatedAt: number;
  incidents: Incident[];
  piles: Pile[];
  signals: Signal[];
  assets: Asset[];
  activity: ActivityEvent[];
  positions: Record<string, Position>;
  savedLayouts: SavedLayout[];
  spatialBundles: SpatialBundle[];
  tombstones: Tombstone[];
  selectedIncidentId?: string;
  /** True only for the seeded web-demo workspace; a pre-existing real workspace never gets this flag. */
  demoWorkspace?: boolean;
  demoSeedVersion?: number;
}

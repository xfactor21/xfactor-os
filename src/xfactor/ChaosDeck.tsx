import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AppWindow, Archive, Boxes, Command, Crosshair, Download, ExternalLink, FileText, Flame,
  FolderMinus, FolderPlus, Grip, Hammer, History, Image, Layers3, Link2, Music, Play, Plus, Radio,
  RotateCcw, Save, Search, Shuffle, Sparkles, Star, TerminalSquare, Trash2, Undo2, Upload, Video, WifiOff, X, Zap,
  Check, Code2, Eye, EyeOff, SlidersHorizontal, ArrowRightLeft, FolderTree, Globe2, Settings
} from 'lucide-react';
import { loadBoards } from '../modules/studio/boards';
import { applyM6Settings, loadM6Settings, type M6Settings } from './m6Settings';
import PlasmaSignalWorkspace from './PlasmaSignalWorkspace';
import GlobalSpatialToggle from './GlobalSpatialToggle';
import { SpatialRoomProvider, SpatialSurface } from './TrueSpatial';
import { gcSpatialOffsets } from './spatialOffsets';
import { bundleBadge, linkSpatialEntities } from './spatialBundles';
import { usePlasmaMode } from './plasmaMode';
import './spatialGlobal.css';
import type { Asset, Incident, IncidentPriority, IncidentStatus, Signal, SignalType, WorkspaceState } from './domain';
import {
  appendCoalescedIncidentEdit, dismissQuarantine, event, exportWorkspace, loadWorkspace, loadWorkspaceWithRecovery,
  newAsset, newIncident, newLayout, newPile, newSignal, normalizeWorkspace, normalizeWorkspaceLenient,
  saveWorkspace, workspaceClock, WORKSPACE_STORAGE_KEY, type WorkspaceRecovery
} from './store';
import { isEntityTrashed, liveAssets, liveIncidents, liveLayouts, livePiles, liveSignals, permanentlyDeleteEntity, restoreEntity, softDeleteEntity, trashedEntities } from './trash';
import { createDragSession, rotatedCardBoundsPct, type DragSession } from './drag';
import { useCommittedField } from './commitField';
import { validateAccountInput } from './accountValidation';
import { APP_VERSION, BUILD_LABEL } from './buildInfo';
import {
  DEMO_COPY, DEMO_SAMPLE_INCIDENT_ID, IS_DEMO, canCreateDemoUserItems, canRestoreDemoUserItem,
  demoQuotaState, demoTip, demoTipForView, dismissDemoTip, isDemoSeedEntity, isSurfaceLocked,
  loadDismissedDemoTips, resetDemoTips, shouldSeedDemoWorkspace, type DemoTipId,
} from './demo';
import { createDemoSeedWorkspace } from './demoSeed';
import DemoSampleProject from './DemoSampleProject';
import { DemoAccountNotice, DemoBanner, DemoLimitPrompt, DemoTag, DemoTipPopup, LockedRoom, type DemoLimitPromptState } from './DemoChrome';
import { loadSeenWhatsNewVersion, markWhatsNewSeen, shouldShowWhatsNew, whatsNewFor } from './whatsNew';
import { safeGetItem } from './safeStorage';
import { LazyRoom } from '../components/RoomErrorBoundary';
import { SW_UPDATE_EVENT, applySwUpdate } from '../pwaRuntime';
import { isTauri } from '../lib/platform';
import { mergeWorkspaces, resolveSyncConflict, withTombstone, type SyncConflictStrategy } from './workspaceMerge';
import { applyBackup, buildBackup, parseBackup, type BackupPreview, type FullBackup } from './backup';
import { STORAGE_ERROR_EVENT, storageFailureMessage, type StorageErrorDetail } from './safeStorage';
import { assetStoreErrorMessage, deleteAssetBlob, getAssetBlob, kindFromFile, putAssetBlob } from './assetStore';
import { createCommandDispatch, dispatchCommand, dueLabel, parseCommand, type RoomTarget } from './commandGrammar';
import { fuzzyRank } from './fuzzy';
import { frequentCommands, loadCommandHistory, recentCommands, recordCommandUse, type CommandHistoryEntry } from './commandHistory';
import { applyUndoToWorkspace, consumeUndo, createUndoEntry, peekUndo, popUndo, pushUndo, type UndoAction, type UndoEntry } from './undoStack';
import {
  applyLayoutWindowRects, bringToFront, closeWindow, focusedWindow, loadWindowSession, minimizeWindow,
  openWindow, restoreWindow, saveWindowSession, setWindowRect, windowRectsByIncident,
  type FloatingWindow, type WindowKind, type WindowSession,
} from './windowManager';
import WindowLayer from './WindowLayer';
import { arrowDirection, initialFocusId, nextFocusId, nudgePosition, roomForNumberKey } from './keyboardNav';
import { createRestorePoint, markDailyRestorePointTaken, shouldCreateDailyRestorePoint } from './restorePoints';
import { computeSignalDigest } from './signalDigest';
import {
  dismissInstallPrompt, fileFromLaunchParams, initialOnlineState, installPromptDismissed,
  isBackupFileName, isStandaloneDisplay, parseShareParams, shareCaptureText, shouldShowInstallPrompt,
  type BeforeInstallPromptEventLike, type LaunchParamsLike,
} from './pwaPremium';
import { SupabaseWorkspaceSyncAdapter , canPushWorkspace, syncReadyAfterPull } from './syncAdapter';
import { useAuthStore } from '../stores/authStore';
import { supabaseConfigured } from '../lib/supabase';
import { isEditableTarget, moveActiveIndex, shortcutAllowed } from './a11y';
import { topmostLayer, type LayerState } from './layers';
import { Dialog } from './dialogs';
import { MotionSlider, RollingNumber, ToastStack, Tooltip, useReducedMotion, type ToastItem } from './motion';
import { SIGNAL_FORMULAS, computeSignalMetrics, effectiveHeat, heatBreakdown } from './signalMetrics';
import { CoverageReadout } from './SignalMetricsPanel';
import TutorialOverlay from './TutorialOverlay';
import { markTutorialComplete, tutorialCompleted } from './tutorialSteps';
import HelpOverlay from './HelpOverlay';
import CardContextMenu, { type CardMenuState } from './CardContextMenu';
import IncidentContextPanel from './IncidentContextPanel';
import { captureStudioSnapshot, flushStudioAutosaves, restoreStudioSnapshot, studioSnapshotDirty, type StudioSnapshot } from './studioSnapshot';
import './xfactor.css';
import './motion.css';

type View = 'deck' | 'piles' | 'signal' | 'vault' | 'tape' | 'trash' | 'fabrix' | 'files' | 'browser' | 'terminal' | 'settings' | 'sample';

type VaultCategory = 'all'|'browser'|'code'|'images'|'media'|'links'|'studio'|'files';

const assetIcon = (kind: string) => kind === 'image' ? Image : kind === 'audio' ? Music : kind === 'video' ? Video : kind === 'code' ? Code2 : kind === 'studio' ? Hammer : FileText;
const statusOrder: IncidentStatus[]=['FERAL','LIVE','BREACH','DORMANT'];
const priorityOrder: IncidentPriority[]=['LOW','MEDIUM','HIGH','CRITICAL'];

function relative(ts:number) {
  const sec = Math.max(1, Math.floor((Date.now()-ts)/1000));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec/60)}m`;
  if (sec < 86400) return `${Math.floor(sec/3600)}h`;
  return `${Math.floor(sec/86400)}d`;
}
function clonePositions<T>(value:T):T { return typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value)) as T; }
function downloadText(name:string,text:string,type='application/json') { const url=URL.createObjectURL(new Blob([text],{type})); const a=document.createElement('a'); a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500); }
function safeUrl(value?:string){try{return value?new URL(value).toString():undefined}catch{return undefined}}
function DeferredRoom({label}:{label:string}) {
  return <div className="xf-deferred-room" role="status"><span>LOADING // {label}</span><small>HEAVY SYSTEMS WAKE ONLY WHEN YOU ASK FOR THEM.</small></div>;
}

export default function ChaosDeck() {
  const [hadWorkspaceAtBoot] = useState(() => safeGetItem(WORKSPACE_STORAGE_KEY) !== null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(() => shouldShowWhatsNew({ hadWorkspace: hadWorkspaceAtBoot, seenVersion: loadSeenWhatsNewVersion(), currentVersion: APP_VERSION }));
  useEffect(() => { if (!hadWorkspaceAtBoot) markWhatsNewSeen(APP_VERSION); }, [hadWorkspaceAtBoot]);
  const [initialLoad] = useState(loadWorkspaceWithRecovery);
  const [ws, setWs] = useState<WorkspaceState>(() => shouldSeedDemoWorkspace({
    demo: IS_DEMO,
    hadWorkspace: hadWorkspaceAtBoot,
    hasRecovery: Boolean(initialLoad.recovery),
    workspace: initialLoad.workspace,
  }) ? createDemoSeedWorkspace() : initialLoad.workspace);
  const [recovery, setRecovery] = useState<WorkspaceRecovery | undefined>(initialLoad.recovery);
  const [syncConflict, setSyncConflict] = useState<{ remote: WorkspaceState | null; serverUpdatedAt: string | null } | null>(null);
  const [importPreview, setImportPreview] = useState<{ backup: FullBackup; preview: BackupPreview } | null>(null);
  const [backupOverCap, setBackupOverCap] = useState<{ totalBytes: number; capBytes: number; largest: Array<{ name: string; size: number }> } | null>(null);
  const dirtyRef = useRef(new Map<string, number>());
  const [view, setView] = useState<View>('deck');
  const [studio, setStudio] = useState(false);
  const [labLockedOpen, setLabLockedOpen] = useState(false);
  const [demoLimitPrompt, setDemoLimitPrompt] = useState<DemoLimitPromptState | null>(null);
  const [dismissedDemoTips, setDismissedDemoTips] = useState<DemoTipId[]>(() => IS_DEMO ? loadDismissedDemoTips() : []);
  const [activeDemoTipId, setActiveDemoTipId] = useState<DemoTipId | null>(null);
  const [palette, setPalette] = useState(false);
  const [account, setAccount] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [signalQuery, setSignalQuery] = useState('');
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultArchived, setVaultArchived] = useState(false);
  const [vaultCategory,setVaultCategory] = useState<VaultCategory>('all');
  const [capture, setCapture] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => ws.selectedIncidentId ? [ws.selectedIncidentId] : []);
  const [assetDraft, setAssetDraft] = useState('');
  const [persistenceError, setPersistenceError] = useState(false);
  const [cloudError, setCloudError] = useState(false);
  // Toast stack (M9 aria-live + Motion Toast primitive): info toasts
  // announce politely; undo toasts carry their restore action;
  // success toasts draw the two-stage tick.
  const [toasts,setToasts]=useState<ToastItem[]>([]);
  const toastTimers=useRef(new Map<string,number>());
  const [confirmRequest,setConfirmRequest]=useState<{title:string;body:string;confirmLabel:string;onConfirm:()=>void}|null>(null);
  const [helpOpen,setHelpOpen]=useState(false);
  const [tutorialOpen,setTutorialOpen]=useState(false);
  const [cardMenu,setCardMenu]=useState<CardMenuState|null>(null);
  const [layoutsOpen,setLayoutsOpen]=useState(false);
  const [paletteActive,setPaletteActive]=useState(0);
  const [speedDialOpen,setSpeedDialOpen]=useState(false);
  const [studioExitPrompt,setStudioExitPrompt]=useState(false);
  const [vaultDragOver,setVaultDragOver]=useState(false);
  const [dropDock,setDropDock]=useState<string|null>(null);
  const [longPressId,setLongPressId]=useState<string|null>(null);
  const [metricsTick,setMetricsTick]=useState(0);
  const studioSnapshotRef=useRef<StudioSnapshot|null>(null);
  const downInfoRef=useRef<{x:number;y:number;shift:boolean;id:string}|null>(null);
  const longPressTimer=useRef<number|null>(null);
  const reducedMotion=useReducedMotion();
  const [swUpdateReady,setSwUpdateReady]=useState(false);
  const [dragPreview,setDragPreview]=useState<{id:string;x:number;y:number}|null>(null);
  const [m6Settings,setM6Settings]=useState<M6Settings>(loadM6Settings);
  // Phase 4 state: windowed mode (opt-in per session), global undo,
  // Command Deck history, keyboard focus, PWA premium, wallpaper.
  const [windowSession,setWindowSession]=useState<WindowSession>(loadWindowSession);
  const [undoStack,setUndoStack]=useState<UndoEntry[]>([]);
  const undoCallbacks=useRef(new Map<string,()=>void>());
  const [commandHistory,setCommandHistory]=useState<CommandHistoryEntry[]>(loadCommandHistory);
  const [paletteError,setPaletteError]=useState<string|null>(null);
  const [focusedCardId,setFocusedCardId]=useState<string|null>(null);
  const [online,setOnline]=useState<boolean>(initialOnlineState);
  const [installPromptEvent,setInstallPromptEvent]=useState<BeforeInstallPromptEventLike|null>(null);
  const [installDismissed,setInstallDismissed]=useState<boolean>(installPromptDismissed);
  const [wallpaperUrl,setWallpaperUrl]=useState<string|null>(null);
  const mainRef=useRef<HTMLElement>(null);
  const dragSession=useRef<DragSession|null>(null);
  const floorRef = useRef<HTMLDivElement>(null);
  const importRef=useRef<HTMLInputElement>(null);
  const fileRef=useRef<HTMLInputElement>(null);
  const syncReady = useRef(false);
  const syncTimer = useRef<number | null>(null);
  const syncGeneration = useRef(0);
  const lastServerUpdatedAt = useRef<string | null>(null);
  const syncConflictRef = useRef<{ remote: WorkspaceState | null; serverUpdatedAt: string | null } | null>(null);
  const authUser = useAuthStore(s => s.user);
  const initAuth = useAuthStore(s => s.init);

  useEffect(() => { setPersistenceError(!saveWorkspace(ws)); }, [ws]);
  // Boot readiness (M15): the shell is interactive once ChaosDeck mounts.
  useEffect(() => { window.dispatchEvent(new Event('xfactor:shell-interactive')); }, []);
  // PWA update prompt (M5): surface, never force-reload mid-edit.
  useEffect(() => {
    const onUpdate = () => setSwUpdateReady(true);
    window.addEventListener(SW_UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(SW_UPDATE_EVENT, onUpdate);
  }, []);
  useEffect(() => {
    applyM6Settings(m6Settings);
    const onSettings=(event:Event)=>setM6Settings((event as CustomEvent<M6Settings>).detail ?? loadM6Settings());
    window.addEventListener('xfactor:m6-settings',onSettings as EventListener);
    return()=>window.removeEventListener('xfactor:m6-settings',onSettings as EventListener);
  }, []);
  // Signal metrics recompute on workspace change and once a minute
  // (stale/captures windows move with the clock, not just edits).
  useEffect(() => {
    const timer = window.setInterval(() => setMetricsTick(t => t + 1), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const metrics = useMemo(() => { void metricsTick; return computeSignalMetrics(ws); }, [ws, metricsTick]);
  const digest = useMemo(() => { void metricsTick; return computeSignalDigest(ws); }, [ws, metricsTick]);
  // Daily restore point (Phase 4): first load of the day snapshots
  // the workspace before the day's edits begin.
  useEffect(() => {
    if (!shouldCreateDailyRestorePoint()) return;
    let cancelled = false;
    void createRestorePoint(ws, 'daily', APP_VERSION).then(() => {
      if (!cancelled) markDailyRestorePointTaken();
    }).catch(() => undefined);
    return () => { cancelled = true; };
    // Runs once on mount with the loaded workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Offline indicator (Phase 4).
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);
  // Install prompt (Phase 4): capture, never auto-show the browser UI.
  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPromptEvent(event as unknown as BeforeInstallPromptEventLike);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  // Window session persistence: reload restores, new session starts clean.
  useEffect(() => { saveWindowSession(windowSession); }, [windowSession]);
  // Floor wallpaper (Phase 4): Vault image blob → object URL.
  useEffect(() => {
    let current: string | null = null;
    let cancelled = false;
    const asset = m6Settings.wallpaperAssetId ? ws.assets.find(a => a.id === m6Settings.wallpaperAssetId && a.deletedAt === undefined) : undefined;
    if (!asset?.blobKey) { setWallpaperUrl(null); return; }
    void getAssetBlob(asset.blobKey).then(blob => {
      if (cancelled || !blob) return;
      current = URL.createObjectURL(blob);
      setWallpaperUrl(current);
    }).catch(() => undefined);
    return () => { cancelled = true; if (current) URL.revokeObjectURL(current); };
  }, [m6Settings.wallpaperAssetId, ws.assets]);
  function dismissToast(id:string) {
    const timer = toastTimers.current.get(id);
    if (timer) { window.clearTimeout(timer); toastTimers.current.delete(id); }
    setToasts(prev => prev.filter(t => t.id !== id));
  }
  function pushToast(kind:ToastItem['kind'],label:string,onUndo?:()=>void) {
    const id = crypto.randomUUID();
    setToasts(prev => [...prev.slice(-2), { id, kind, label, onUndo }]);
    const timer = window.setTimeout(() => dismissToast(id), kind === 'undo' ? 8000 : 3400);
    toastTimers.current.set(id, timer);
  }
  const setNotice = (label:string) => pushToast('info', label);
  const setSuccess = (label:string) => pushToast('success', label);
  // Web Share Target (Phase 4): a share lands as a Hotwire capture,
  // then the URL is cleaned so a reload does not re-capture it.
  useEffect(() => {
    const share = parseShareParams(window.location.search);
    if (!share) return;
    const text = shareCaptureText(share);
    window.history.replaceState(null, '', window.location.pathname);
    if (!text) return;
    if (IS_DEMO && ws.demoWorkspace && !canCreateDemoUserItems(ws, 1)) {
      setDemoLimitPrompt({ title: DEMO_COPY.quotaFullTitle, body: DEMO_COPY.quotaFullBody });
      return;
    }
    setWs(prev => {
      const next: WorkspaceState = { ...prev, signals: [newSignal(text, share.url ? 'link' : 'spark', prev.selectedIncidentId), ...prev.signals], activity: [event('signal', 'Captured from a share', prev.selectedIncidentId), ...prev.activity] };
      return normalizeWorkspace(next) ?? next;
    });
    setNotice('SHARED TO HOTWIRE — CAPTURED');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // File handler (Phase 4): opening a .json backup with the
  // installed PWA routes into the B6 import preview.
  useEffect(() => {
    const launchQueue = (window as unknown as { launchQueue?: { setConsumer: (consumer: (params: LaunchParamsLike) => void) => void } }).launchQueue;
    if (!launchQueue?.setConsumer) return;
    launchQueue.setConsumer(params => {
      void fileFromLaunchParams(params).then(file => {
        if (file && isBackupFileName(file.name)) void importBackup(file);
      });
    });
    // importBackup reads refs/state setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onStorageError=(event:Event)=>{ const detail=(event as CustomEvent<StorageErrorDetail>).detail; if(detail) setNotice(storageFailureMessage(detail.reason)); };
    window.addEventListener(STORAGE_ERROR_EVENT,onStorageError as EventListener);
    return()=>window.removeEventListener(STORAGE_ERROR_EVENT,onStorageError as EventListener);
  }, []);
  useEffect(() => {
    const id=ws.selectedIncidentId;
    setSelectedIds(prev => id ? (prev.includes(id) ? prev : [id]) : (prev.length ? [] : prev));
  }, [ws.selectedIncidentId]);
  // Demo mode never initializes auth or sync: a demo session must not
  // read or write a real cloud workspace (see demo.ts).
  useEffect(() => { if (!IS_DEMO) void initAuth(); }, [initAuth]);
  useEffect(() => {
    const generation = ++syncGeneration.current;
    syncReady.current = false;
    lastServerUpdatedAt.current = null;
    syncConflictRef.current = null;
    setSyncConflict(null);
    if (syncTimer.current) { window.clearTimeout(syncTimer.current); syncTimer.current = null; }
    if (IS_DEMO || !authUser) return;
    const adapter = new SupabaseWorkspaceSyncAdapter(authUser.id);
    void adapter.pull().then(result => {
      if (syncGeneration.current !== generation) return;
      setCloudError(false);
      lastServerUpdatedAt.current = result.serverUpdatedAt;
      const remote = result.workspace;
      if (remote) setWs(local => {
        const localClock = workspaceClock(local);
        const remoteClock = workspaceClock(remote);
        // Per-entity merge, never whole-workspace overwrite: offline edits
        // made before this pull survive alongside newer remote entities.
        void localClock; void remoteClock;
        return mergeWorkspaces(local, remote);
      });
      // Push is enabled ONLY after a successful pull. A failed pull leaves
      // syncReady false so local edits can never overwrite unseen remote work.
      syncReady.current = syncReadyAfterPull('success');
    }).catch(err => {
      if (syncGeneration.current !== generation) return;
      syncReady.current = syncReadyAfterPull('failure');
      setCloudError(true);
      console.warn('xFactor.OS cloud pull unavailable',err);
    });
  }, [authUser?.id]);
  useEffect(() => {
    if (IS_DEMO || !canPushWorkspace({ signedIn: authUser !== null, syncReady: syncReady.current, conflictPending: Boolean(syncConflictRef.current) }) || !authUser) return;
    const generation = syncGeneration.current;
    const ownerId = authUser.id;
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      if (syncGeneration.current !== generation) return;
      void new SupabaseWorkspaceSyncAdapter(ownerId).push(ws, lastServerUpdatedAt.current).then(result=>{
        if (syncGeneration.current !== generation) return;
        setCloudError(false);
        if (result.status === 'pushed') {
          lastServerUpdatedAt.current = result.serverUpdatedAt;
        } else {
          // Remote moved since our pull: pause pushes and ask, never overwrite.
          const conflict = { remote: result.remote, serverUpdatedAt: result.serverUpdatedAt };
          syncConflictRef.current = conflict;
          setSyncConflict(conflict);
        }
      }).catch(err => {
        if (syncGeneration.current !== generation) return;
        setCloudError(true);
        console.warn('xFactor.OS cloud push unavailable',err);
      });
    }, 900);
    return () => { if (syncTimer.current) { window.clearTimeout(syncTimer.current); syncTimer.current = null; } };
  }, [ws, authUser]);

  async function resolveConflict(strategy: SyncConflictStrategy) {
    const conflict = syncConflictRef.current;
    if (!conflict) return;
    // Restore point before conflict resolution (Phase 4): whichever
    // side wins, the pre-resolution state stays recoverable.
    await createRestorePoint(ws, 'pre-conflict', APP_VERSION).catch(() => undefined);
    if (!conflict.remote) {
      // The remote row vanished: keeping local work is the only safe answer.
      lastServerUpdatedAt.current = null;
      syncConflictRef.current = null;
      setSyncConflict(null);
      setWs(prev => normalizeWorkspace(prev) ?? prev);
      return;
    }
    const resolved = resolveSyncConflict(ws, conflict.remote, strategy);
    lastServerUpdatedAt.current = conflict.serverUpdatedAt;
    syncConflictRef.current = null;
    setSyncConflict(null);
    setWs(resolved);
    setSelectedIds(resolved.selectedIncidentId ? [resolved.selectedIncidentId] : []);
    setNotice(strategy === 'keep-mine' ? 'KEPT YOUR COPY — SYNCING' : strategy === 'take-remote' ? 'TOOK THE REMOTE COPY' : 'MERGED BOTH COPIES — SYNCING');
  }

  function attemptQuarantineRestore() {
    if (!recovery) return;
    try {
      const restored = normalizeWorkspaceLenient(JSON.parse(recovery.raw));
      if (!restored) { setNotice('RESTORE FAILED — QUARANTINED DATA KEPT FOR EXPORT'); return; }
      dismissQuarantine(recovery.quarantineKey);
      setRecovery(undefined);
      setWs(restored);
      setSelectedIds(restored.selectedIncidentId ? [restored.selectedIncidentId] : []);
      setNotice('QUARANTINED WORKSPACE RESTORED');
    } catch {
      setNotice('RESTORE FAILED — QUARANTINED DATA KEPT FOR EXPORT');
    }
  }
  useEffect(() => {
    const refresh = () => {
      const incoming = loadWorkspace();
      setWs(prev => {
        // Merge per-entity; entities edited in this tab in the last 15s are
        // protected so another tab's save cannot replace in-progress typing.
        const nowMs = Date.now();
        const protect = new Set([...dirtyRef.current.entries()].filter(([, ts]) => nowMs - ts < 15000).map(([id]) => id));
        const merged = mergeWorkspaces(prev, incoming, { protectLocalIds: protect });
        return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged;
      });
    };
    const onStorage = (storageEvent: StorageEvent) => { if (storageEvent.key === WORKSPACE_STORAGE_KEY) refresh(); };
    let channel: BroadcastChannel | null = null;
    try { channel = new BroadcastChannel('xfactor-os-workspace'); channel.onmessage = refresh; } catch { /* enhancement only */ }
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('storage', onStorage); channel?.close(); };
  }, []);
  // Spatial offsets for deleted entities are garbage; collect them whenever
  // the entity set changes (delete handlers also remove them immediately).
  useEffect(() => {
    const valid = new Set<string>([
      ...ws.incidents.map(i => i.id), ...ws.piles.map(pl => pl.id),
      ...ws.signals.map(sg => sg.id), ...ws.assets.map(a => a.id),
      ...ws.activity.map(a => a.id), ...loadBoards().map(b => b.id),
    ]);
    gcSpatialOffsets(valid);
  }, [ws.incidents, ws.piles, ws.signals, ws.assets, ws.activity]);
  useEffect(()=>{
    if (IS_DEMO && ws.demoWorkspace) return;
    const boards=loadBoards();
    if(!boards.length)return;
    setWs(prev=>{
      const existingUris=new Set(prev.assets.filter(a=>a.source==='studio').map(a=>a.uri));
      const additions=boards.filter(b=>!existingUris.has(`studio://${b.id}`)).map(b=>newAsset(b.name,'studio',`studio://${b.id}`,undefined,'studio'));
      return additions.length?{...prev,assets:[...additions,...prev.assets]}:prev;
    });
  },[]);
  useEffect(() => {
    const onStudio=(ev:Event)=>{
      const detail=(ev as CustomEvent<{action:string;board?:{id:string;name:string;mode:string};boardId?:string}>).detail;
      if(!detail)return;
      setWs(prev=>{
        if(detail.action==='delete'&&detail.boardId){const removed=prev.assets.filter(a=>a.uri===`studio://${detail.boardId}`);let next:WorkspaceState={...prev,assets:prev.assets.filter(a=>a.uri!==`studio://${detail.boardId}`),activity:[event('studio','Removed a Design Lab document'),...prev.activity]};for(const asset of removed)next=withTombstone(next,'asset',asset.id);return next;}
        const board=detail.board;if(!board)return prev;
        const uri=`studio://${board.id}`;
        const existing=prev.assets.find(a=>a.uri===uri);
        if(existing)return {...prev,assets:prev.assets.map(a=>a.id===existing.id?{...a,name:board.name,kind:'studio',source:'studio',updatedAt:Date.now()}:a)};
        const asset=newAsset(board.name,'studio',uri,prev.selectedIncidentId,'studio');
        return {...prev,assets:[asset,...prev.assets],activity:[event('studio',`Design Lab document: ${board.name}`,prev.selectedIncidentId),...prev.activity]};
      });
    };
    window.addEventListener('xfactor:studio-board',onStudio as EventListener);
    return()=>window.removeEventListener('xfactor:studio-board',onStudio as EventListener);
  },[]);
  // First-run tutorial (M8): auto-open once, like the DOM version did.
  useEffect(() => {
    if (!IS_DEMO && !tutorialCompleted() && !navigator.webdriver) {
      const t = window.setTimeout(() => setTutorialOpen(true), 650);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, []);
  useEffect(() => {
    const onOpenTutorial = () => setTutorialOpen(true);
    window.addEventListener('xfactor:open-tutorial', onOpenTutorial);
    return () => window.removeEventListener('xfactor:open-tutorial', onOpenTutorial);
  }, []);

  function openStudio() {
    if (isSurfaceLocked('lab')) { setLabLockedOpen(true); return; }
    studioSnapshotRef.current = captureStudioSnapshot();
    setStudio(true);
  }
  function closeStudioNow() {
    setStudioExitPrompt(false);
    studioSnapshotRef.current = null;
    setStudio(false);
  }
  /** Escape / EXIT LAB: never unmount Studio silently with work in flight. */
  function requestStudioExit() {
    const snapshot = studioSnapshotRef.current;
    if (!snapshot || !studioSnapshotDirty(snapshot)) { closeStudioNow(); return; }
    setStudioExitPrompt(true);
  }
  async function saveStudioAndExit() {
    await flushStudioAutosaves();
    closeStudioNow();
    setSuccess('DESIGN LAB DRAFTS SAVED');
  }
  function discardStudioAndExit() {
    const snapshot = studioSnapshotRef.current;
    if (snapshot) restoreStudioSnapshot(snapshot);
    closeStudioNow();
    setNotice('DESIGN LAB SESSION DISCARDED — DRAFTS RESTORED');
  }

  // Keyboard (M9): shortcut guards + topmost-layer Escape. The layer
  // state is read through a ref so the listener binds once.
  const layerStateRef = useRef<LayerState>({
    studioExitPrompt: false, cardContextMenu: false, tutorial: false, help: false,
    confirm: false, importPreview: false, backupOverCap: false, layoutsPopover: false,
    account: false, palette: false, studio: false,
  });
  layerStateRef.current = {
    studioExitPrompt, cardContextMenu: cardMenu !== null, tutorial: tutorialOpen,
    help: helpOpen, confirm: confirmRequest !== null, importPreview: importPreview !== null,
    backupOverCap: backupOverCap !== null, layoutsPopover: layoutsOpen,
    account, palette, studio,
  };
  // Refs for the once-bound keyboard listener (Phase 4 shortcuts
  // read live state without rebinding).
  const viewRef = useRef(view);
  viewRef.current = view;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const performUndoRef = useRef(performUndo);
  performUndoRef.current = performUndo;
  const createPileFromSelectionRef = useRef(createPileFromSelection);
  createPileFromSelectionRef.current = createPileFromSelection;
  const windowSessionRef = useRef(windowSession);
  windowSessionRef.current = windowSession;
  const floorArrowRef = useRef<(key:string)=>void>(() => undefined);
  floorArrowRef.current = (key:string) => {
    const direction = arrowDirection(key);
    if (!direction) return;
    const ids = visibleIncidents.map(i => i.id);
    if (!ids.length) return;
    const current = focusedCardId && ids.includes(focusedCardId) ? focusedCardId : initialFocusId(ws.positions, ids);
    if (!current) return;
    const next = focusedCardId ? nextFocusId(current, direction, ws.positions, ids) : current;
    focusCard(next ?? current);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      // Ctrl/Cmd+K toggles the palette from anywhere, including
      // inputs and CodeMirror — it is the way out of typing. Studio
      // owns its keyboard while open, so the palette stays closed.
      if (mod && e.key.toLowerCase() === 'k') {
        if (layerStateRef.current.studio) return;
        e.preventDefault();
        setPalette(v => !v);
        setPaletteQuery('');
        setPaletteActive(0);
        return;
      }
      if (mod && e.key.toLowerCase() === 'j') {
        if (!shortcutAllowed('signal-jump', e.target)) return;
        e.preventDefault();
        setView('signal');
        return;
      }
      // Ctrl/Cmd+Z (Phase 4): app-level undo ONLY outside editable
      // fields — inside inputs/CodeMirror, native undo keeps its job.
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!shortcutAllowed('undo', e.target)) return;
        if (layerStateRef.current.studio || topmostLayer(layerStateRef.current)) return;
        e.preventDefault();
        performUndoRef.current();
        return;
      }
      // Number keys 1–0 switch rooms (Phase 4); silent while typing
      // or while a dialog layer owns the keyboard.
      if (!mod && !e.altKey && /^[0-9]$/.test(e.key)) {
        if (!shortcutAllowed('other', e.target)) return;
        if (layerStateRef.current.studio || topmostLayer(layerStateRef.current)) return;
        const room = roomForNumberKey(e.key);
        if (room) { e.preventDefault(); setView(room); }
        return;
      }
      // P piles the current selection from the Floor (Phase 4).
      if (!mod && !e.altKey && (e.key === 'p' || e.key === 'P')) {
        if (!shortcutAllowed('other', e.target)) return;
        if (layerStateRef.current.studio || topmostLayer(layerStateRef.current)) return;
        if (viewRef.current === 'deck' && selectedIdsRef.current.length > 0) {
          e.preventDefault();
          createPileFromSelectionRef.current();
        }
        return;
      }
      if (e.key === '?' && !mod && !e.altKey) {
        if (!shortcutAllowed('help', e.target)) return;
        if (layerStateRef.current.studio) return;
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      // Floor arrows from anywhere non-editable (Phase 4): when no
      // card holds focus yet, the first arrow lands on the
      // topmost-leftmost card. Card-level arrows are handled by
      // cardKeyDown; this path covers body focus.
      if (!mod && arrowDirection(e.key)) {
        if (!shortcutAllowed('other', e.target)) return;
        if (layerStateRef.current.studio || topmostLayer(layerStateRef.current)) return;
        if (viewRef.current !== 'deck') return;
        const activeCard = (e.target as HTMLElement | null)?.closest?.('[data-incident-id]');
        if (activeCard) return; // cardKeyDown owns it
        e.preventDefault();
        floorArrowRef.current(e.key);
        return;
      }
      if (e.key === 'Escape') {
        const top = topmostLayer(layerStateRef.current);
        if (!top) {
          // No dialog layer: Escape minimizes the focused window.
          const focused = focusedWindow(windowSessionRef.current.windows);
          if (focused) {
            e.preventDefault();
            setWindowSession(prev => ({ ...prev, windows: minimizeWindow(prev.windows, focused.id) }));
          }
          return;
        }
        e.preventDefault();
        switch (top) {
          case 'studio-exit-prompt': setStudioExitPrompt(false); break;
          case 'card-context-menu': setCardMenu(null); break;
          case 'tutorial': markTutorialComplete(); setTutorialOpen(false); break;
          case 'help': setHelpOpen(false); break;
          case 'confirm': setConfirmRequest(null); break;
          case 'import-preview': setImportPreview(null); break;
          case 'backup-over-cap': setBackupOverCap(null); break;
          case 'layouts-popover': setLayoutsOpen(false); break;
          case 'account': setAccount(false); break;
          case 'palette': setPalette(false); break;
          case 'studio': requestStudioExit(); break;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // requestStudioExit reads refs/state setters only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = selectedIds[0];
  const chosen = useMemo(() => liveIncidents(ws).find(s => s.id === selected) ?? liveIncidents(ws).find(i=>!i.archived), [ws, selected]);
  const visibleIncidents=useMemo(()=>liveIncidents(ws).filter(i=>!i.archived),[ws]);
  const vaultAssets=useMemo(()=>liveAssets(ws)
    .filter(asset=>asset.archived===vaultArchived)
    .filter(asset=>!vaultQuery||`${asset.name} ${asset.kind} ${asset.tags.join(' ')}`.toLowerCase().includes(vaultQuery.toLowerCase()))
    .filter(asset=>{
      if(vaultCategory==='all')return true;
      if(vaultCategory==='browser')return asset.tags.some(tag=>tag.startsWith('browser-'))||asset.tags.includes('offline-site');
      if(vaultCategory==='code')return asset.kind==='code'||asset.tags.includes('component')||asset.tags.includes('browser-project');
      if(vaultCategory==='images')return asset.kind==='image';
      if(vaultCategory==='media')return asset.kind==='audio'||asset.kind==='video';
      if(vaultCategory==='links')return asset.kind==='link';
      if(vaultCategory==='studio')return asset.source==='studio'||asset.kind==='studio';
      if(vaultCategory==='files')return asset.source==='file';
      return true;
    }),[ws,vaultArchived,vaultQuery,vaultCategory]);
  // Spatial display mode is an OS-level presentation state. Incident layouts remain scoped separately.
  const plasma = usePlasmaMode('global');
  const demoWorkspace = IS_DEMO && ws.demoWorkspace === true;
  const demoQuota = useMemo(() => demoQuotaState(ws), [ws]);

  function showDemoQuotaPrompt() {
    setDemoLimitPrompt({ title: DEMO_COPY.quotaFullTitle, body: DEMO_COPY.quotaFullBody });
  }
  function guardDemoCreation(count = 1): boolean {
    if (!demoWorkspace) return true;
    if (canCreateDemoUserItems(ws, count)) return true;
    showDemoQuotaPrompt();
    return false;
  }
  function guardDemoRestore(kind: 'incident' | 'signal' | 'pile' | 'asset' | 'layout', id: string): boolean {
    if (!demoWorkspace) return true;
    if (canRestoreDemoUserItem(ws, kind, id)) return true;
    showDemoQuotaPrompt();
    return false;
  }
  function guardSeededContent(entity: { demoSeed?: boolean } | undefined): boolean {
    if (!demoWorkspace || !isDemoSeedEntity(entity)) return false;
    setNotice(DEMO_COPY.seededLocked);
    return true;
  }
  function resetDemoData() {
    if (!demoWorkspace) return;
    setConfirmRequest({
      title: 'RESET DEMO DATA?',
      body: 'This restores the seeded demo workspace and removes items you added during this demo. Seeded play state (dragged cards, checked demo tasks, favorites) also resets. Your real workspace is not touched because this browser is in the seeded demo workspace.',
      confirmLabel: 'RESET DEMO',
      onConfirm: () => {
        const seeded = createDemoSeedWorkspace();
        setWs(seeded);
        setSelectedIds([DEMO_SAMPLE_INCIDENT_ID]);
        setDemoLimitPrompt(null);
        setView('deck');
        setSuccess('DEMO DATA RESET — SEEDED WORKSPACE RESTORED');
      },
    });
  }
  function openDemoTips() {
    setActiveDemoTipId(demoTipForView(view).id);
  }
  function dismissActiveDemoTip() {
    if (!activeDemoTipId) return;
    const dismissed = dismissDemoTip(activeDemoTipId);
    setDismissedDemoTips(dismissed);
    if (activeDemoTipId === 'welcome') {
      const pageTip = demoTipForView(view);
      setActiveDemoTipId(pageTip.id !== 'welcome' && !dismissed.includes(pageTip.id) ? pageTip.id : null);
    } else {
      setActiveDemoTipId(null);
    }
  }
  function resetAllDemoTips() {
    setDismissedDemoTips(resetDemoTips());
    setActiveDemoTipId('welcome');
  }
  useEffect(() => {
    if (!IS_DEMO || studio || activeDemoTipId) return;
    const timer = window.setTimeout(() => {
      if (!dismissedDemoTips.includes('welcome')) {
        setActiveDemoTipId('welcome');
        return;
      }
      const pageTip = demoTipForView(view);
      if (!dismissedDemoTips.includes(pageTip.id)) setActiveDemoTipId(pageTip.id);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [view, dismissedDemoTips, activeDemoTipId, studio]);

  function patch(recipe:(draft:WorkspaceState)=>WorkspaceState) {
    setWs(prev => {
      const next = normalizeWorkspace({...recipe(prev),updatedAt:Date.now()}) ?? prev;
      // Permanent removals (Trash purge, permanent delete) release their
      // Vault blobs; soft-deletes keep the asset row, so blobs survive.
      const nextBlobKeys = new Set(next.assets.flatMap(a => a.blobKey ? [a.blobKey] : []));
      for (const asset of prev.assets) {
        if (asset.blobKey && !nextBlobKeys.has(asset.blobKey)) void deleteAssetBlob(asset.blobKey).catch(() => undefined);
      }
      // Persist synchronously so a commit flushed during pagehide
      // (reload inside the edit debounce window) is durable before
      // teardown; the save effect re-saves and surfaces errors.
      saveWorkspace(next);
      return next;
    });
  }
  function record(label:string,type='system',incidentId?:string){patch(p=>({...p,activity:[event(type,label,incidentId),...p.activity]}));}
  /** Shared destructive-action gate (M1): honors confirmDeletes everywhere. */
  function requestDestructive(request:{title:string;body:string;confirmLabel:string;onConfirm:()=>void}) {
    if (m6Settings.confirmDeletes) setConfirmRequest(request);
    else request.onConfirm();
  }
  /**
   * Undo (M1 toast + Phase 4 Ctrl+Z): every destructive action
   * pushes a stack entry. The toast and Ctrl+Z consume the same
   * entry — first one wins, the other is a no-op. Entity restores
   * carry a typed action; workspace restores carry a callback.
   */
  function showUndo(label:string,onUndo:()=>void,action?:UndoAction) {
    const entry = createUndoEntry(label, action ?? { type: 'restore-workspace' });
    undoCallbacks.current.set(entry.id, onUndo);
    setUndoStack(prev => pushUndo(prev, entry));
    pushToast('undo', label, () => {
      setUndoStack(prev => consumeUndo(prev, entry.id));
      onUndo();
    });
  }
  /** Ctrl+Z: apply the newest unconsumed undo entry. */
  function performUndo() {
    const entry = peekUndo(undoStack);
    if (!entry) { setNotice('NOTHING TO UNDO'); return; }
    if (entry.action.type === 'restore-entity' && !guardDemoRestore(entry.action.kind, entry.action.entityId)) return;
    setUndoStack(prev => popUndo(prev).stack);
    if (entry.action.type === 'restore-entity') {
      const action = entry.action;
      patch(p => applyUndoToWorkspace(p, entry).state);
      void action;
      setSuccess(`UNDONE — ${entry.label}`);
      return;
    }
    const callback = undoCallbacks.current.get(entry.id);
    if (callback) { callback(); setSuccess(`UNDONE — ${entry.label}`); }
    else setNotice('THAT UNDO IS NO LONGER AVAILABLE');
  }
  /* ---------------- Windowed mode (Phase 4) ---------------- */
  function mainBounds() {
    const rect = mainRef.current?.getBoundingClientRect();
    return { width: rect?.width ?? 1200, height: rect?.height ?? 800 };
  }
  function openFloatingWindow(kind:WindowKind, incidentId?:string, title?:string) {
    const id = kind === 'blackbox' && incidentId ? `win-blackbox-${incidentId}` : `win-${kind}`;
    const result = openWindow(windowSession.windows, {
      id, kind, incidentId,
      title: title ?? (kind === 'blackbox' ? `BLACKBOX // ${ws.incidents.find(i=>i.id===incidentId)?.name ?? 'INCIDENT'}` : kind.toUpperCase()),
      rect: kind === 'blackbox' && incidentId ? savedWindowRect(incidentId) : undefined,
    }, mainBounds());
    setWindowSession({ enabled: true, windows: result.windows });
    if (result.replacedId) setNotice('WINDOW LIMIT REACHED — OLDEST WINDOW REPLACED');
  }
  function savedWindowRect(incidentId:string) {
    for (const layout of liveLayouts(ws)) {
      if (layout.windows?.[incidentId]) return layout.windows[incidentId];
    }
    return undefined;
  }
  function toggleWindowedMode() {
    if (windowSession.enabled) {
      setWindowSession({ enabled: false, windows: [] });
      setNotice('WINDOWED MODE OFF — SINGLE WINDOW');
    } else {
      setWindowSession(prev => ({ ...prev, enabled: true }));
      if (chosen) openFloatingWindow('blackbox', chosen.id);
      setNotice('WINDOWED MODE ON — DRAG WINDOWS BY THEIR TITLEBAR');
    }
  }
  function selectIncident(id:string, additive=false) {
    // Additive toggle (Shift-click / Space): toggling OFF the
    // primary selection moves the primary to the next selected
    // card instead of the selection effect re-adding it.
    const next = additive
      ? (selectedIds.includes(id) ? selectedIds.filter(x=>x!==id) : [id,...selectedIds])
      : [id];
    setSelectedIds(next);
    patch(p => ({...p, selectedIncidentId: next[0]}));
  }
  /** Open an incident's dossier: select it and reveal the Blackbox (or its window, in windowed mode). */
  function openIncident(id:string) {
    selectIncident(id);
    if (windowSession.enabled) {
      openFloatingWindow('blackbox', id);
      return;
    }
    setView('deck');
    window.setTimeout(() => {
      const blackbox = document.querySelector<HTMLElement>('.xf-blackbox');
      if (!blackbox) return;
      blackbox.classList.remove('incident-focus-pulse');
      void blackbox.offsetWidth;
      blackbox.classList.add('incident-focus-pulse');
      blackbox.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      window.setTimeout(() => blackbox.classList.remove('incident-focus-pulse'), 1400);
    }, 0);
  }
  function cancelLongPress() {
    if (longPressTimer.current) { window.clearTimeout(longPressTimer.current); longPressTimer.current = null; }
    setLongPressId(null);
  }
  function pointerDown(e:React.PointerEvent,id:string) {
    const floor = floorRef.current; if (!floor) return;
    const floorRect = floor.getBoundingClientRect();
    const cardRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const start = ws.positions[id] ?? {x:20,y:20,rotation:0};
    const bounds = rotatedCardBoundsPct(cardRect.width, cardRect.height, floorRect.width, floorRect.height, start.rotation);
    // Transient drag (M3): moves update preview state only; the
    // workspace commits exactly once, on release.
    dragSession.current = createDragSession({
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPosition: start,
      floorWidthPx: floorRect.width,
      floorHeightPx: floorRect.height,
      bounds,
      onCommit: (commitId, position) => patch(p => ({...p,positions:{...p.positions,[commitId]:{...(p.positions[commitId]??{x:20,y:20,rotation:0}),x:position.x,y:position.y}}})),
    });
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    downInfoRef.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey, id };
    selectIncident(id,e.shiftKey);
    // Long Press primitive: 400ms sink, then lift + context menu.
    // A drag (movement past the click threshold) cancels the press.
    cancelLongPress();
    if (e.button === 0 && !e.shiftKey) {
      setLongPressId(id);
      longPressTimer.current = window.setTimeout(() => {
        setCardMenu({ incidentId: id, x: e.clientX, y: e.clientY });
      }, 400);
    }
  }
  function pointerMove(e:React.PointerEvent) {
    const session = dragSession.current; if (!session) return;
    const down = downInfoRef.current;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) cancelLongPress();
    const preview = session.move(e.clientX, e.clientY);
    setDragPreview({id:session.id,x:preview.x,y:preview.y});
  }
  function pointerUp() {
    const session = dragSession.current; if (!session) return;
    const down = downInfoRef.current;
    const wasClick = !session.moved && down !== null && !down.shift && cardMenu?.incidentId !== down.id;
    const clickId = down?.id;
    session.end();
    dragSession.current = null;
    downInfoRef.current = null;
    cancelLongPress();
    setDragPreview(null);
    // Click (no drag) opens the dossier — the behavior the retired
    // DOM enhancer provided, now in React (M8 parity).
    if (wasClick && clickId) openIncident(clickId);
  }
  function pointerCancel() {
    dragSession.current?.cancel();
    dragSession.current = null;
    downInfoRef.current = null;
    cancelLongPress();
    setDragPreview(null);
  }
  function focusCard(id:string) {
    setFocusedCardId(id);
    document.querySelector<HTMLElement>(`[data-incident-id="${id}"]`)?.focus();
  }
  /**
   * Floor keyboard loop (Phase 4): arrows move focus spatially,
   * Enter opens, Space toggles multi-select, Alt+arrows nudge
   * (Shift = coarse). All paths respect the editable guards.
   */
  function cardKeyDown(e:React.KeyboardEvent,id:string) {
    if (isEditableTarget(e.target)) return;
    const direction = arrowDirection(e.key);
    if (direction) {
      e.preventDefault();
      const ids = visibleIncidents.map(i => i.id);
      if (e.altKey) {
        const floor = floorRef.current;
        const card = document.querySelector<HTMLElement>(`[data-incident-id="${id}"]`);
        const position = ws.positions[id] ?? {x:20,y:20,rotation:0};
        const floorRect = floor?.getBoundingClientRect();
        const cardRect = card?.getBoundingClientRect();
        const bounds = floorRect && cardRect && floorRect.width > 0 && floorRect.height > 0 && cardRect.width > 0
          ? rotatedCardBoundsPct(cardRect.width, cardRect.height, floorRect.width, floorRect.height, position.rotation)
          : { cardWidthPct: 20, cardHeightPct: 20 };
        const next = nudgePosition(position, direction, e.shiftKey, bounds);
        patch(p => ({...p,positions:{...p.positions,[id]:next}}));
        setFocusedCardId(id);
        return;
      }
      const nextId = nextFocusId(id, direction, ws.positions, ids);
      if (nextId) focusCard(nextId);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      openIncident(id);
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      selectIncident(id, true);
      setFocusedCardId(id);
    }
  }
  function cardContextMenu(e:React.MouseEvent,id:string) {
    e.preventDefault();
    selectIncident(id, e.shiftKey);
    setCardMenu({ incidentId: id, x: e.clientX, y: e.clientY });
  }
  function scatter() {
    patch(p => ({...p, positions:Object.fromEntries(visibleIncidents.map((s,i)=>[s.id,{x:4+Math.random()*72,y:4+Math.random()*68,rotation:-5+Math.random()*10+i*.12}])), activity:[event('layout','RIOT MODE scattered the Floor'),...p.activity]}));
  }
  function organize() {
    patch(p => ({...p, positions:Object.fromEntries(visibleIncidents.map((s,i)=>[s.id,{x:5+(i%3)*31,y:8+Math.floor(i/3)*36,rotation:0}])), activity:[event('layout','STACK IT restored deterministic order'),...p.activity]}));
  }
  function saveLayout() {
    const name=`DAMAGE ${ws.savedLayouts.length+1}`;
    const windows = windowRectsByIncident(windowSession.windows);
    patch(p=>({...p,savedLayouts:[newLayout(name,p.positions,windows),...p.savedLayouts],activity:[event('layout',`Saved ${name}`),...p.activity]}));
    setNotice(`${name} SAVED`);
  }
  function restoreLayout(id:string) {
    const layout=ws.savedLayouts.find(l=>l.id===id); if(!layout)return;
    patch(p=>({...p,positions:clonePositions(layout.positions),activity:[event('layout',`Restored ${layout.name}`),...p.activity]}));
    if (layout.windows) setWindowSession(prev => ({ ...prev, windows: applyLayoutWindowRects(prev.windows, layout.windows) }));
  }
  function renameLayout(id:string,name:string) {
    if (guardSeededContent(ws.savedLayouts.find(l => l.id === id))) return;
    const trimmed=name.trim(); if(!trimmed)return;
    patch(p=>({...p,savedLayouts:p.savedLayouts.map(l=>l.id===id?{...l,name:trimmed.slice(0,120),updatedAt:Date.now()}:l)}));
  }
  function attachAsset(assetId:string,incidentId:string) {
    if (guardSeededContent(ws.assets.find(a => a.id === assetId))) return;
    patch(p=>({...p,assets:p.assets.map(a=>a.id===assetId?{...a,incidentId,updatedAt:Date.now()}:a),activity:[event('asset','Attached material to incident',incidentId),...p.activity]}));
  }
  function detachAsset(assetId:string) {
    if (guardSeededContent(ws.assets.find(a => a.id === assetId))) return;
    patch(p=>({...p,assets:p.assets.map(a=>a.id===assetId?{...a,incidentId:undefined,updatedAt:Date.now()}:a)}));
  }
  function deleteLayout(id:string){
    const layout=ws.savedLayouts.find(l=>l.id===id); if(!layout)return;
    if (guardSeededContent(layout)) return;
    requestDestructive({
      title:'FORGET THIS LAYOUT?',
      body:`${layout.name} moves to Trash for 30 days. Undo restores it, and its Tape entry can restore it later.`,
      confirmLabel:'MOVE TO TRASH',
      onConfirm:()=>{ patch(p=>softDeleteEntity(p,'layout',id)); showUndo(`DELETED ${layout.name}`,()=>patch(p=>restoreEntity(p,'layout',id)),{type:'restore-entity',kind:'layout',entityId:id}); },
    });
  }
  function addIncident(name?:string) {
    if (!guardDemoCreation(1)) return;
    const incident=newIncident(name);
    patch(p=>({...p,incidents:[...p.incidents,incident],positions:{...p.positions,[incident.id]:{x:34,y:24,rotation:-1.4}},selectedIncidentId:incident.id,activity:[event('incident',`Created ${incident.name}`,incident.id),...p.activity]}));
    setSelectedIds([incident.id]); setView('deck');
  }
  function markDirty(id:string){ dirtyRef.current.set(id, Date.now()); }
  function updateIncident(id:string, changes:Partial<Incident>) {
    if (guardSeededContent(ws.incidents.find(i => i.id === id))) return;
    markDirty(id);
    // Commits only (M2): fields call this on blur/Enter/debounce, and
    // repeated edits coalesce into one Tape event per editing session.
    patch(p=>({...p,incidents:p.incidents.map(i=>i.id===id?{...i,...changes,updatedAt:Date.now()}:i),activity:appendCoalescedIncidentEdit(p.activity,id)}));
  }
  function archiveIncident(id:string) {
    if (guardSeededContent(ws.incidents.find(i => i.id === id))) return;
    patch(p=>({...p,incidents:p.incidents.map(i=>i.id===id?{...i,archived:true,updatedAt:Date.now()}:i),selectedIncidentId:p.selectedIncidentId===id?undefined:p.selectedIncidentId,activity:[event('incident','Archived incident',id),...p.activity]}));
    setSelectedIds(prev=>prev.filter(x=>x!==id));
  }
  function removeIncident(id:string) {
    const incident=ws.incidents.find(i=>i.id===id); if(!incident)return;
    if (guardSeededContent(incident)) return;
    requestDestructive({
      title:'DELETE THIS INCIDENT?',
      body:`${incident.name} moves to Trash for 30 days with its position, relations, pile membership, signals, and assets intact. Undo restores it in place; after 30 days it is permanently removed.`,
      confirmLabel:'MOVE TO TRASH',
      onConfirm:()=>{
        patch(p=>softDeleteEntity(p,'incident',id));
        setSelectedIds(prev=>prev.filter(x=>x!==id));
        showUndo(`DELETED ${incident.name}`,()=>patch(p=>restoreEntity(p,'incident',id)),{type:'restore-entity',kind:'incident',entityId:id});
      },
    });
  }
  function deleteSignal(signal:Signal) {
    if (guardSeededContent(signal)) return;
    requestDestructive({
      title:'DELETE THIS SIGNAL?',
      body:'The signal moves to Trash for 30 days. Undo restores it, and its Tape entry can restore it later.',
      confirmLabel:'MOVE TO TRASH',
      onConfirm:()=>{ patch(p=>softDeleteEntity(p,'signal',signal.id)); showUndo('DELETED SIGNAL',()=>patch(p=>restoreEntity(p,'signal',signal.id)),{type:'restore-entity',kind:'signal',entityId:signal.id}); },
    });
  }
  function restoreFromTape(kind:'incident'|'pile'|'signal'|'asset'|'layout',id:string) {
    if (!guardDemoRestore(kind, id)) return;
    patch(p=>restoreEntity(p,kind,id));
    setSuccess('RESTORED FROM TRASH');
  }
  function addCapture(type:SignalType='spark',textOverride?:string,dueAt?:number): boolean {
    const text=(textOverride??capture).trim(); if(!text)return false;
    if (!guardDemoCreation(1)) return false;
    // Command Deck tasks land on the focused incident (Phase 4);
    // Hotwire captures keep the single-selection routing.
    const incidentId = dueAt !== undefined ? chosen?.id : (selectedIds.length===1?selectedIds[0]:undefined);
    patch(p=>({...p,signals:[newSignal(text,type,incidentId,dueAt),...p.signals],activity:[event('signal',`Captured ${type}${incidentId?' into incident':''}${dueAt?` due ${dueLabel(dueAt)}`:''}`,incidentId),...p.activity]}));
    if(!textOverride)setCapture('');
    return true;
  }
  /** Resolve an incident name fuzzily (Command Deck 2.0); null when nothing matches. */
  function resolveIncidentByName(name:string): Incident | null {
    const hits = fuzzyRank(name, liveIncidents(ws).filter(i=>!i.archived), i=>i.name, i=>`${i.kind} ${i.tags.join(' ')}`, 5);
    return hits[0]?.item ?? null;
  }
  function openIncidentByName(name:string) {
    const incident = resolveIncidentByName(name);
    if (!incident) { setPaletteError(`No incident matches “${name}”. Try FIND ${name.toUpperCase()} to search everything.`); return; }
    setPalette(false);
    setPaletteError(null);
    noteCommandUse(`open ${incident.name}`);
    openIncident(incident.id);
  }
  function pileByName(first:string, second:string) {
    const a = resolveIncidentByName(first);
    const b = resolveIncidentByName(second);
    if (!a || !b) { setPaletteError(`Could not find ${!a ? `“${first}”` : `“${second}”`}. Pile needs two existing incidents.`); return; }
    if (a.id === b.id) { setPaletteError('Those resolve to the same incident — a pile needs two different ones.'); return; }
    const existing = livePiles(ws).find(p => a.pileIds.includes(p.id) && b.pileIds.includes(p.id));
    setPalette(false);
    setPaletteError(null);
    if (existing) { setNotice(`${a.name} + ${b.name} ALREADY PILED IN ${existing.name}`); setView('piles'); return; }
    if (!guardDemoCreation(1)) return;
    const pile = newPile(`${a.name} + ${b.name}`.slice(0, 60));
    patch(p=>({...p,piles:[pile,...p.piles],incidents:p.incidents.map(i=>(i.id===a.id||i.id===b.id)&&!i.pileIds.includes(pile.id)?{...i,pileIds:[...i.pileIds,pile.id],updatedAt:Date.now()}:i),activity:[event('pile',`Piled ${a.name} with ${b.name}`),...p.activity]}));
    noteCommandUse(`pile ${a.name} with ${b.name}`);
    setSuccess(`PILED ${a.name} WITH ${b.name}`);
    setView('piles');
  }
  function noteCommandUse(label:string) {
    setCommandHistory(recordCommandUse(label));
  }
  function updateSignal(id:string,changes:Partial<Signal>){
    const signal = ws.signals.find(s => s.id === id);
    if (demoWorkspace && isDemoSeedEntity(signal)) {
      const allowedPlayState = Object.keys(changes).every(key => key === 'done' || key === 'completedAt' || key === 'pinned');
      if (!allowedPlayState) { setNotice(DEMO_COPY.seededLocked); return; }
    }
    markDirty(id);
    // Completion time drives the "loops closed today" metric (M4):
    // stamp it when a task closes, clear it when it reopens.
    const withCompletion:Partial<Signal> = changes.done === true ? {...changes,completedAt:Date.now()} : changes.done === false ? {...changes,completedAt:undefined} : changes;
    patch(p=>({...p,signals:p.signals.map(s=>s.id===id?{...s,...withCompletion,updatedAt:Date.now()}:s)}));
  }
  function linkBundle(kind:'incident'|'signal'|'asset'|'studio',firstId:string,secondId:string){
    patch(p=>linkSpatialEntities(p,kind,firstId,secondId));
    setNotice('PLASMA BUNDLE CREATED');
  }
  function createPileFromSelection() {
    if(!selectedIds.length)return;
    if (!guardDemoCreation(1)) return;
    const pile=newPile(selectedIds.length>1?'SELECTED DAMAGE':'NEW PILE');
    patch(p=>({...p,piles:[pile,...p.piles],incidents:p.incidents.map(i=>selectedIds.includes(i.id)&&!i.pileIds.includes(pile.id)?{...i,pileIds:[...i.pileIds,pile.id]}:i),activity:[event('pile',`Created ${pile.name} with ${selectedIds.length} incident(s)`),...p.activity]}));
    setView('piles');
  }
  function togglePile(id:string) { patch(p=>({...p,piles:p.piles.map(x=>x.id===id?{...x,collapsed:!x.collapsed}:x)})); }
  function removePile(id:string) {
    const pile=ws.piles.find(p=>p.id===id); if(!pile)return;
    if (guardSeededContent(pile)) return;
    requestDestructive({
      title:'REMOVE THIS PILE?',
      body:`${pile.name} moves to Trash for 30 days. Its incidents keep their membership, so undo restores the pile exactly.`,
      confirmLabel:'MOVE TO TRASH',
      onConfirm:()=>{ patch(p=>softDeleteEntity(p,'pile',id)); showUndo(`DELETED ${pile.name}`,()=>patch(p=>restoreEntity(p,'pile',id)),{type:'restore-entity',kind:'pile',entityId:id}); },
    });
  }
  function toggleIncidentPile(incidentId:string,pileId:string){patch(p=>({...p,incidents:p.incidents.map(i=>i.id===incidentId?{...i,pileIds:i.pileIds.includes(pileId)?i.pileIds.filter(x=>x!==pileId):[...i.pileIds,pileId],updatedAt:Date.now()}:i)}));}
  function addAssetDraft() {
    const name=assetDraft.trim(); if(!name)return;
    if (!guardDemoCreation(1)) return;
    const url=safeUrl(name); const kind = url ? 'link' : 'other';
    patch(p=>({...p,assets:[newAsset(name,kind,url,chosen?.id,'reference'),...p.assets],activity:[event('asset',`Vaulted ${name}`,chosen?.id),...p.activity]}));
    setAssetDraft('');
  }
  async function ingestFiles(files:FileList|null){
    if(!files?.length)return;
    const allFiles = Array.from(files);
    let filesToImport = allFiles;
    if (demoWorkspace) {
      const remaining = demoQuota.remaining;
      if (remaining <= 0) { showDemoQuotaPrompt(); if(fileRef.current)fileRef.current.value=''; return; }
      filesToImport = allFiles.slice(0, remaining);
    }
    for(const file of filesToImport){
      const id=crypto.randomUUID(), blobKey=`file-${id}`;
      try{
        await putAssetBlob(blobKey,file);
        const asset=newAsset(file.name,kindFromFile(file),undefined,chosen?.id,'file');
        asset.id=id;asset.blobKey=blobKey;asset.mime=file.type;asset.size=file.size;
        patch(p=>({...p,assets:[asset,...p.assets],activity:[event('asset',`Imported file ${file.name}`,chosen?.id),...p.activity]}));
      }catch(err){console.error(err);setNotice(`COULD NOT VAULT ${file.name} — ${assetStoreErrorMessage(err)}`);}
    }
    if (demoWorkspace && filesToImport.length < allFiles.length) {
      setNotice(`DEMO QUOTA — IMPORTED ${filesToImport.length} OF ${allFiles.length} FILES`);
      showDemoQuotaPrompt();
    }
    if(fileRef.current)fileRef.current.value='';
  }
  function patchAsset(asset:Asset, changes:Partial<Asset>) {
    if (demoWorkspace && isDemoSeedEntity(asset)) {
      const allowedPlayState = Object.keys(changes).every(key => key === 'favorite');
      if (!allowedPlayState) { setNotice(DEMO_COPY.seededLocked); return; }
    }
    markDirty(asset.id);
    patch(p=>({...p,assets:p.assets.map(x=>x.id===asset.id?{...x,...changes,updatedAt:Date.now()}:x)}));
  }
  function deleteAsset(asset:Asset){
    if (guardSeededContent(asset)) return;
    requestDestructive({
      title:'DELETE THIS ASSET?',
      body:`${asset.name} moves to Trash for 30 days${asset.blobKey?' with its Vault file kept':''}. Undo restores it; permanent removal after 30 days deletes the file too.`,
      confirmLabel:'MOVE TO TRASH',
      onConfirm:()=>{ patch(p=>softDeleteEntity(p,'asset',asset.id)); showUndo(`DELETED ${asset.name}`,()=>patch(p=>restoreEntity(p,'asset',asset.id)),{type:'restore-entity',kind:'asset',entityId:asset.id}); },
    });
  }
  async function exportBackup(){
    try{
      const result=await buildBackup(ws,APP_VERSION);
      if(!result.ok){ setBackupOverCap({totalBytes:result.totalBytes,capBytes:result.capBytes,largest:result.largest}); return; }
      downloadText(`xfactor-os-backup-${new Date().toISOString().slice(0,10)}.xfactor-backup.json`,result.json);
      record('Exported full workspace backup (includes Vault files)','backup');
      setSuccess('FULL BACKUP EXPORTED — VAULT FILES INCLUDED');
    }catch(err){ console.error(err); setNotice(`BACKUP FAILED — ${assetStoreErrorMessage(err)}`); }
  }
  function exportMetadataOnlyBackup(){
    downloadText(`xfactor-os-backup-metadata-${new Date().toISOString().slice(0,10)}.json`,exportWorkspace(ws));
    record('Exported metadata-only backup (Vault files NOT included)','backup');
    setBackupOverCap(null);
    setNotice('METADATA-ONLY BACKUP EXPORTED — VAULT FILES NOT INCLUDED');
  }
  /** Vault drag-and-drop (P5-rest): a lone backup JSON starts the B6 preview flow; anything else vaults as files. */
  async function handleVaultDrop(files:FileList|null){
    if(!files?.length)return;
    const list=Array.from(files);
    const backupFile=list.length===1&&(list[0].name.toLowerCase().endsWith('.json')||list[0].type==='application/json')?list[0]:undefined;
    setDropDock(backupFile?backupFile.name:`${list.length} FILE${list.length===1?'':'S'}`);
    window.setTimeout(()=>setDropDock(null),1600);
    if(backupFile){ await importBackup(backupFile); return; }
    await ingestFiles(files);
  }
  async function importBackup(file?:File){
    if(!file)return;
    if (demoWorkspace) {
      setDemoLimitPrompt({
        title: 'BACKUP RESTORE IS OFF IN THE SEEDED DEMO',
        body: 'Restoring a backup would replace the seeded demo workspace. Export remains available, and the full build or desktop app can restore backups without the demo limits.',
      });
      if(importRef.current)importRef.current.value='';
      return;
    }
    try{
      const parsed=parseBackup(await file.text());
      if(!parsed.ok){ setNotice(`BACKUP REJECTED — ${parsed.error.toUpperCase()}`); return; }
      // Import-replace is a destructive site (M1): with confirmDeletes
      // on, the preview is the confirm step; with it off, the restore
      // proceeds and the undo toast + pre-import snapshot protect it.
      if (m6Settings.confirmDeletes) setImportPreview({backup:parsed.backup,preview:parsed.preview});
      else await runImport(parsed.backup);
    }catch(err){ console.error(err); setNotice('BACKUP REJECTED — COULD NOT READ THAT FILE'); }
    finally{ if(importRef.current)importRef.current.value=''; }
  }
  async function runImport(backup:FullBackup){
    try{
      // Capture a full undo copy before replacing anything; if the
      // current Vault is over the backup cap, the pre-import snapshot
      // inside applyBackup remains the recovery path.
      const undoCopy = await buildBackup(ws,APP_VERSION).catch(()=>null);
      const restored=await applyBackup(backup,ws);
      setImportPreview(null);
      setWs(restored);
      setSelectedIds(restored.selectedIncidentId?[restored.selectedIncidentId]:[]);
      setSuccess('WORKSPACE RESTORED — PRE-IMPORT SNAPSHOT SAVED');
      if (undoCopy?.ok) {
        const undoBackup = undoCopy.backup;
        showUndo('WORKSPACE REPLACED BY BACKUP',()=>{ void applyBackup(undoBackup,restored).then(previous=>{ setWs(previous); setSelectedIds(previous.selectedIncidentId?[previous.selectedIncidentId]:[]); setNotice('IMPORT UNDONE — PREVIOUS WORKSPACE RESTORED'); }).catch(()=>setNotice('IMPORT UNDO FAILED — PRE-IMPORT SNAPSHOT KEPT')); });
      }
    }catch(err){ console.error(err); setNotice(`RESTORE FAILED — ${assetStoreErrorMessage(err)}`); }
  }
  async function confirmImport(){
    if(!importPreview)return;
    await runImport(importPreview.backup);
  }
  function toggleRelation(a:string,b:string){if(a===b)return;patch(p=>({...p,incidents:p.incidents.map(i=>{if(i.id!==a&&i.id!==b)return i;const other=i.id===a?b:a;return {...i,relatedIncidentIds:i.relatedIncidentIds.includes(other)?i.relatedIncidentIds.filter(x=>x!==other):[...i.relatedIncidentIds,other],updatedAt:Date.now()};}),activity:[event('relation','Changed incident relation',a),...p.activity]}));}

  function exportActivity(){
    downloadText(`xfactor-os-activity-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify({exportedAt:new Date().toISOString(),product:'xFactor.OS',count:ws.activity.length,activity:ws.activity},null,2));
    setNotice('ACTIVITY EXPORTED — TAPE HISTORY ARCHIVED TO FILE');
  }
  // Fuzzy entity search (Phase 4): deterministic ranking across
  // incidents, piles, signals, and assets.
  const entityResults = useMemo(() => {
    const q=paletteQuery.trim(); if(q.length<1)return [];
    type EntityResult = {id:string;label:string;kind:'INCIDENT'|'PILE'|'SIGNAL'|'ASSET';incidentId?:string;score:number};
    const incidents=fuzzyRank(q,liveIncidents(ws),i=>i.name,i=>`${i.kind} ${i.tags.join(' ')} ${i.description}`,5).map(h=>({id:h.item.id,label:h.item.name,kind:'INCIDENT' as const,score:h.score}));
    const piles=fuzzyRank(q,livePiles(ws),p=>p.name,p=>p.stamp,3).map(h=>({id:h.item.id,label:h.item.name,kind:'PILE' as const,score:h.score}));
    const signals=fuzzyRank(q,liveSignals(ws),s=>s.text,s=>s.type,4).map(h=>({id:h.item.id,label:h.item.text,kind:'SIGNAL' as const,incidentId:h.item.incidentId,score:h.score}));
    const assets=fuzzyRank(q,liveAssets(ws),a=>a.name,a=>`${a.kind} ${a.tags.join(' ')}`,4).map(h=>({id:h.item.id,label:h.item.name,kind:'ASSET' as const,incidentId:h.item.incidentId,score:h.score}));
    const all:EntityResult[]=[...incidents,...piles,...signals,...assets];
    return all.sort((a,b)=>b.score-a.score||a.label.length-b.label.length||(a.label<b.label?-1:a.label>b.label?1:0)||(a.id<b.id?-1:1)).slice(0,12);
  },[paletteQuery,ws]);
  function openEntity(result:{id:string;label:string;kind:'INCIDENT'|'PILE'|'SIGNAL'|'ASSET';incidentId?:string}) {
    setPalette(false);
    setPaletteError(null);
    noteCommandUse(result.label);
    if(result.kind==='INCIDENT'){openIncident(result.id);return;}
    if(result.kind==='PILE'){setView('piles');return;}
    if(result.incidentId) selectIncident(result.incidentId);
    setView(result.kind==='SIGNAL'?'signal':'vault');
  }
  function command(label:string) {
    setPalette(false);
    setPaletteError(null);
    noteCommandUse(label);
    if(label==='New incident') addIncident();
    if(label==='Riot Mode') { setView('deck'); scatter(); }
    if(label==='Stack It') { setView('deck'); organize(); }
    if(label==='Design Lab') openStudio();
    if(label==='Signal') setView('signal');
    if(label==='Vault') setView('vault');
    if(label==='Piles') setView('piles');
    if(label==='Tape') setView('tape');
    if(label==='Floor') setView('deck');
    if(label==='Terminal'||label==='Workbench') setView('terminal');
    if(label==='Files') setView('files');
    if(label==='Browser') setView('browser');
    if(label==='fabriX Suite') setView('fabrix');
    if(label==='Settings') setView('settings');
    if(label==='Normal mode') plasma.setMode('normal');
    if(label==='Plasma mode') plasma.setMode('plasma');
    if(label==='Matter mode') plasma.setMode('matter');
    if(label==='Create pile') createPileFromSelection();
    if(label==='Backup workspace') void exportBackup();
    if(label==='Restore workspace') importRef.current?.click();
    if(label==='Save current layout') saveLayout();
    if(label==='Account & sync') setAccount(true);
    if(label==='Open command help') setHelpOpen(true);
    if(label==='Take the tour') setTutorialOpen(true);
    if(label==='Trash') setView('trash');
    if(label==='Windowed mode') toggleWindowedMode();
    if(label==='Blackbox window'){ if(chosen) openFloatingWindow('blackbox',chosen.id); else setNotice('NO INCIDENT SELECTED FOR A BLACKBOX WINDOW'); }
    if(label==='Signal window') openFloatingWindow('signal');
    if(label==='Tape window') openFloatingWindow('tape');
    if(label==='Vault window') openFloatingWindow('vault');
    if(label==='Undo last delete') performUndo();
    if(label==='Create restore point'){ void createRestorePoint(ws,'manual',APP_VERSION).then(meta=>setSuccess(`RESTORE POINT CREATED — ${meta.counts.incidents} INCIDENTS, ${meta.blobCount} FILES`)).catch(()=>setNotice('RESTORE POINT FAILED — STORAGE UNAVAILABLE')); }
  }
  function openRoomByTarget(target:RoomTarget) {
    if (target==='lab') { openStudio(); return; }
    if (target==='floor') { setView('deck'); return; }
    setView(target);
  }
  // Typed dispatch map (P10): every parsed command type has one handler.
  const commandDispatch = createCommandDispatch({
    riot: () => command('Riot Mode'),
    stack: () => command('Stack It'),
    newIncident: name => { addIncident(name); setPalette(false); setPaletteError(null); },
    capture: (text, signalType, dueAt) => {
      if (!addCapture(signalType, text, dueAt)) return;
      noteCommandUse(dueAt ? `task ${text} due ${dueLabel(dueAt)}` : `${signalType} ${text}`);
      setPalette(false); setPaletteQuery(''); setPaletteError(null); setView('signal');
      if (dueAt) setSuccess(`TASK DUE ${dueLabel(dueAt)}${chosen?` ON ${chosen.name}`:''}`);
    },
    openRoom: target => { setPalette(false); setPaletteError(null); openRoomByTarget(target); },
    openIncident: name => openIncidentByName(name),
    pile: (first, second) => pileByName(first, second),
    search: query => { setPaletteQuery(query); setPaletteActive(0); setPaletteError(null); },
    help: () => { setPalette(false); setPaletteError(null); setHelpOpen(true); },
    error: (message, example) => setPaletteError(`${message} Try: ${example}`),
    unknown: () => runPaletteActive(),
  });
  function runPaletteInput() {
    dispatchCommand(commandDispatch, parseCommand(paletteQuery));
  }
  const allCommands = [
    {label:'Floor',hint:'PLAN',icon:Crosshair},{label:'Signal',hint:'PLAN',icon:Radio},{label:'Piles',hint:'PLAN',icon:Boxes},{label:'Vault',hint:'PLAN',icon:Archive},{label:'Tape',hint:'PLAN',icon:History},{label:'Trash',hint:'PLAN',icon:Trash2},
    {label:'New incident',hint:'ORGANIZE',icon:Plus},{label:'Create pile',hint:'ORGANIZE',icon:FolderPlus},{label:'Save current layout',hint:'ORGANIZE',icon:Save},{label:'Riot Mode',hint:'ORGANIZE',icon:Shuffle},{label:'Stack It',hint:'ORGANIZE',icon:Layers3},{label:'Undo last delete',hint:'ORGANIZE',icon:Undo2},
    {label:'Files',hint:'DEV TOOLS',icon:FolderTree},{label:'Browser',hint:'DEV TOOLS',icon:Globe2},{label:'Design Lab',hint:'DEV TOOLS',icon:Hammer},{label:'Workbench',hint:'DEV TOOLS',icon:TerminalSquare},
    {label:'Normal mode',hint:'SPATIAL',icon:Layers3},{label:'Plasma mode',hint:'SPATIAL',icon:Sparkles},{label:'Matter mode',hint:'SPATIAL',icon:Boxes},
    {label:'Windowed mode',hint:'WINDOWS',icon:AppWindow},{label:'Blackbox window',hint:'WINDOWS',icon:AppWindow},{label:'Signal window',hint:'WINDOWS',icon:AppWindow},{label:'Tape window',hint:'WINDOWS',icon:AppWindow},{label:'Vault window',hint:'WINDOWS',icon:AppWindow},
    {label:'fabriX Suite',hint:'SYSTEM',icon:Link2},{label:'Settings',hint:'SYSTEM',icon:Settings},{label:'Account & sync',hint:'SYSTEM',icon:Radio},{label:'Open command help',hint:'SYSTEM',icon:Command},{label:'Take the tour',hint:'SYSTEM',icon:Sparkles},
    {label:'Backup workspace',hint:'DATA',icon:Download},{label:'Restore workspace',hint:'DATA',icon:Upload},{label:'Create restore point',hint:'DATA',icon:History},
  ];
  const commands = paletteQuery.trim()
    ? fuzzyRank(paletteQuery, allCommands, c=>c.label, c=>c.hint, 24).map(h=>h.item)
    : allCommands;
  // Recents + frequent (Phase 4): shown when the palette opens empty.
  const recentLabels = recentCommands(commandHistory, 5);
  const frequentLabels = frequentCommands(commandHistory, 5).filter(label => !recentLabels.includes(label));
  // History entries that are palette commands reuse them; grammar
  // entries (e.g. "pile A with B") become runnable options that
  // re-dispatch their grammar text.
  type PaletteCommand = typeof allCommands[number] & { grammar?: string };
  const historyCommands = (labels:string[]): PaletteCommand[] => labels.map(label => {
    const found = allCommands.find(c => c.label === label);
    return found ?? { label, hint: 'HISTORY', icon: History, grammar: label };
  });
  const commandGroups = paletteQuery.trim()
    ? [{group:'COMMANDS',items:commands}].filter(section=>section.items.length)
    : [
        {group:'RECENT',items:historyCommands(recentLabels)},
        {group:'FREQUENT',items:historyCommands(frequentLabels)},
        ...['PLAN','ORGANIZE','DEV TOOLS','SPATIAL','WINDOWS','SYSTEM','DATA']
          .map(group=>({group,items:commands.filter(command=>command.hint===group&&!recentLabels.includes(command.label)&&!frequentLabels.includes(command.label))})),
      ].filter(section=>section.items.length);
  // Flattened palette options for listbox keyboard navigation (M9):
  // commands first (grouped order), then entity results.
  type PaletteOption =
    | { kind:'command'; id:string; label:string; hint:string; icon:typeof Command; grammar?:string }
    | { kind:'entity'; id:string; label:string; hint:string; entity:{id:string;label:string;kind:'INCIDENT'|'PILE'|'SIGNAL'|'ASSET';incidentId?:string} };
  const paletteOptions: PaletteOption[] = [
    ...commandGroups.flatMap(section => section.items.map(c => ({ kind:'command' as const, id:`cmd-${section.group}-${c.label}`, label:c.label, hint:c.hint, icon:c.icon, grammar:(c as PaletteCommand).grammar }))),
    ...entityResults.map(r => ({ kind:'entity' as const, id:`ent-${r.kind}-${r.id}`, label:r.label, hint:r.kind, entity:r })),
  ];
  function runPaletteActive() {
    const option = paletteOptions[Math.min(paletteActive, paletteOptions.length - 1)];
    if (!option) return;
    if (option.kind === 'command') {
      if (option.grammar) { noteCommandUse(option.grammar); dispatchCommand(commandDispatch, parseCommand(option.grammar)); }
      else command(option.label);
    } else openEntity(option.entity);
  }
  function paletteKeyDown(e:React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setPaletteActive(current => moveActiveIndex(current, paletteOptions.length, e.key as 'ArrowDown'|'ArrowUp'|'Home'|'End'));
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); runPaletteInput(); }
  }
  /** Floating-window contents (Phase 4): real room data, compact. */
  function renderWindowContent(win:FloatingWindow) {
    if (win.kind === 'blackbox') {
      const incident = liveIncidents(ws).find(i => i.id === win.incidentId);
      if (!incident) return <div className="xf-window-empty">THIS INCIDENT IS IN TRASH OR GONE. <button onClick={()=>setView('trash')}>OPEN TRASH</button></div>;
      return <Blackbox key={incident.id} chosen={incident} ws={ws} onChange={updateIncident} onEditDirty={markDirty} onArchive={archiveIncident} onDelete={removeIncident} onSignal={updateSignal} onAddSignal={(type,text)=>addCapture(type,text)} onToggleRelation={toggleRelation} onNavigate={target=>{if(target==='lab')openStudio();else setView(target);}} onAttach={assetId=>attachAsset(assetId,incident.id)} onDetach={detachAsset} onOpenSample={IS_DEMO ? ()=>setView('sample') : undefined}/>;
    }
    if (win.kind === 'signal') {
      const signals = liveSignals(ws).slice(0, 14);
      return <div className="xf-window-list">{signals.length===0?<p>NO SIGNAL YET — HOTWIRE IS WAITING.</p>:signals.map(s=><div className="xf-window-row" key={s.id}><button aria-label={s.done?'Reopen':'Mark done'} onClick={()=>updateSignal(s.id,{done:!s.done})}>{s.done?<Check size={11}/>:<span className={`sig-dot ${s.type}`}/>}</button><span>{s.text}{s.dueAt?` · DUE ${dueLabel(s.dueAt)}`:''}</span><small>{s.type.toUpperCase()} {s.demoSeed && <DemoTag/>}</small></div>)}<button className="xf-view-all" onClick={()=>setView('signal')}>OPEN SIGNAL ROOM</button></div>;
    }
    if (win.kind === 'tape') {
      return <div className="xf-window-list">{ws.activity.slice(0,14).map(a=>{const restorable=a.entityKind&&a.entityId&&isEntityTrashed(ws,a.entityKind,a.entityId);return <div className="xf-window-row" key={a.id}><span>{a.label}</span><small>{relative(a.createdAt)} AGO</small>{restorable&&<button onClick={()=>restoreFromTape(a.entityKind!,a.entityId!)}>RESTORE</button>}</div>;})}<button className="xf-view-all" onClick={()=>setView('tape')}>OPEN TAPE</button></div>;
    }
    const assets = liveAssets(ws).filter(a=>!a.archived).slice(0, 14);
    return <div className="xf-window-list">{assets.length===0?<p>VAULT IS EMPTY.</p>:assets.map(a=><div className="xf-window-row" key={a.id}><span>{a.name}</span><small>{a.kind.toUpperCase()} {a.demoSeed && <DemoTag/>}</small></div>)}<button className="xf-view-all" onClick={()=>setView('vault')}>OPEN VAULT</button></div>;
  }

  if (studio) return <div className={`xf-studio-shell ${plasma.mode==='plasma'?'xf-plasma-mode':plasma.mode==='matter'?'xf-matter-mode':''} ${plasma.transitioning?'xf-spatial-transition':''}`}>{plasma.transitioning&&<div className="xf-spatial-transition-mask"><b>RECASTING MATERIAL</b><span>{plasma.mode.toUpperCase()} → {(plasma.targetMode??plasma.mode).toUpperCase()}</span><small>DIRECT MATERIAL RECAST · CONTENT STAYS LIVE</small></div>}<button className="xf-studio-exit" onClick={requestStudioExit}><X size={15}/> EXIT LAB</button><LazyRoom label="DESIGN LAB" load={() => import('../modules/studio')} fallback={<DeferredRoom label="DESIGN LAB"/>}>{Studio=><Studio active plasma={plasma} onBundle={(firstId,secondId)=>linkBundle('studio',firstId,secondId)} bundleLabel={id=>bundleBadge(ws,'studio',id)}/>}</LazyRoom>{studioExitPrompt&&<Dialog label="Leave Design Lab?" role="alertdialog" onBackdropMouseDown={()=>setStudioExitPrompt(false)}><div className="palette-divider">LEAVE DESIGN LAB?</div><p>You changed Design Lab work this session. Drafts autosave as you work — Save flushes the last autosaves and keeps everything. Discard restores the drafts exactly as they were when you opened the Lab.</p><div><button onClick={()=>void saveStudioAndExit()}>SAVE &amp; EXIT</button> <button onClick={discardStudioAndExit}>DISCARD SESSION</button> <button onClick={()=>setStudioExitPrompt(false)}>STAY</button></div></Dialog>}</div>;

  return <div className={`xf-root ${IS_DEMO ? 'xf-demo' : ''} ${plasma.mode === 'plasma' ? `xf-plasma-mode plasma-${plasma.look}` : plasma.mode === 'matter' ? `xf-matter-mode matter-${plasma.look}` : ''} ${plasma.transitioning ? 'xf-spatial-transition' : ''}`}>
    {IS_DEMO && <DemoBanner demoWorkspace={demoWorkspace} quotaUsed={demoWorkspace ? demoQuota.used : undefined} quotaLimit={demoWorkspace ? demoQuota.limit : undefined} onOpenSample={()=>setView('sample')} onOpenTips={openDemoTips} onResetDemo={resetDemoData}/>}
    <div className="xf-noise"/><div className="xf-scan"/>{plasma.transitioning&&<div className="xf-spatial-transition-mask"><b>RECASTING MATERIAL</b><span>{plasma.mode.toUpperCase()} → {(plasma.targetMode??plasma.mode).toUpperCase()}</span><small>DIRECT MATERIAL RECAST · CONTENT STAYS LIVE</small></div>}
    {persistenceError&&<div className="xf-system-alert fatal" role="alert" aria-live="assertive">LOCAL STORAGE IS UNAVAILABLE — WORKSPACE METADATA MAY NOT SURVIVE A RELOAD.</div>}
    {recovery&&<div className="xf-system-alert fatal" role="alert">A DAMAGED WORKSPACE WAS FOUND AND QUARANTINED BEFORE ANYTHING WAS OVERWRITTEN. YOUR ORIGINAL DATA IS PRESERVED{recovery.quarantineKey?` AT ${recovery.quarantineKey}`:' IN MEMORY FOR THIS SESSION'}. <button onClick={()=>downloadText('xfactor-os-quarantined-workspace.json',recovery.raw)}>EXPORT QUARANTINED DATA</button> <button onClick={attemptQuarantineRestore}>ATTEMPT RESTORE</button> <button onClick={()=>{dismissQuarantine(recovery.quarantineKey);setRecovery(undefined);}}>DISMISS</button></div>}
    {syncConflict&&<div className="xf-system-alert" role="alert">REMOTE CHANGED SINCE YOU LOADED — ANOTHER SESSION SAVED NEWER WORK{syncConflict.remote?` (${syncConflict.remote.incidents.length} INCIDENTS, ${syncConflict.remote.assets.length} ASSETS REMOTE VS ${ws.incidents.length} / ${ws.assets.length} HERE)`:''}. NOTHING HAS BEEN OVERWRITTEN. <button onClick={()=>resolveConflict('keep-mine')}>KEEP MINE</button> <button onClick={()=>resolveConflict('take-remote')}>TAKE REMOTE</button> <button onClick={()=>resolveConflict('merge')}>MERGE</button></div>}
    {cloudError&&<div className="xf-system-alert">CLOUD SYNC IS OFFLINE — LOCAL WORK CONTINUES SAFELY.</div>}
    {swUpdateReady&&<div className="xf-system-alert" role="status">NEW VERSION READY — RELOAD WHEN YOU ARE BETWEEN EDITS. NOTHING RELOADS ON ITS OWN. <button onClick={applySwUpdate}>RELOAD NOW</button> <button onClick={()=>setSwUpdateReady(false)}>LATER</button></div>}
    {!IS_DEMO&&shouldShowInstallPrompt({hasPromptEvent:installPromptEvent!==null,dismissed:installDismissed,standalone:isStandaloneDisplay()})&&<div className="xf-system-alert" role="status">INSTALL xFactor.OS AS AN APP — OFFLINE SHELL, SHARE TARGET, AND BACKUP FILE HANDLING INCLUDED. <button onClick={()=>{const promptEvent=installPromptEvent;setInstallPromptEvent(null);if(promptEvent)void promptEvent.prompt();}}>INSTALL</button> <button onClick={()=>{dismissInstallPrompt();setInstallDismissed(true);}}>NOT NOW</button></div>}
    <ToastStack toasts={toasts} onDismiss={dismissToast}/>
    {IS_DEMO && demoLimitPrompt && <DemoLimitPrompt prompt={demoLimitPrompt} quotaUsed={demoWorkspace ? demoQuota.used : undefined} quotaLimit={demoWorkspace ? demoQuota.limit : undefined} onClose={()=>setDemoLimitPrompt(null)} onResetDemo={demoWorkspace ? resetDemoData : undefined}/>}
    {IS_DEMO && activeDemoTipId && !demoLimitPrompt && <DemoTipPopup tip={demoTip(activeDemoTipId)} onDismiss={dismissActiveDemoTip} onResetTips={resetAllDemoTips}/>}
    {whatsNewOpen&&whatsNewFor(APP_VERSION)&&<Dialog label={whatsNewFor(APP_VERSION)!.headline} onBackdropMouseDown={()=>{markWhatsNewSeen(APP_VERSION);setWhatsNewOpen(false);}}><div className="palette-divider">{whatsNewFor(APP_VERSION)!.headline.toUpperCase()}</div><ul className="xf-whats-new">{whatsNewFor(APP_VERSION)!.changes.map(change=><li key={change}>{change}</li>)}</ul><div><button onClick={()=>{markWhatsNewSeen(APP_VERSION);setWhatsNewOpen(false);}}>GOT IT</button></div></Dialog>}
    {confirmRequest&&<Dialog label={confirmRequest.title} role="alertdialog" onBackdropMouseDown={()=>setConfirmRequest(null)}><div className="palette-divider">{confirmRequest.title}</div><p>{confirmRequest.body}</p><div><button onClick={()=>{const action=confirmRequest.onConfirm;setConfirmRequest(null);action();}}>{confirmRequest.confirmLabel}</button> <button onClick={()=>setConfirmRequest(null)}>CANCEL</button></div></Dialog>}
    <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={e=>void importBackup(e.target.files?.[0])}/>
    <input ref={fileRef} type="file" multiple hidden onChange={e=>void ingestFiles(e.target.files)}/>
    <header className="xf-topbar">
      <div className="xf-brand"><img src="/xfactor-m6-icon.png" alt="xFactor.OS — xFactor mask logo"/><div><b>xFACTOR.OS</b><span>{IS_DEMO ? '// WEB DEMO — LIMITED BUILD' : '// CONTROLLED CHAOS SYSTEM'} <i>{BUILD_LABEL}</i></span></div></div>
      <div className="xf-top-status"><button aria-label="Open Signal — next-move coverage details" onClick={()=>setView('signal')}><Radio size={13}/> <CoverageReadout metrics={metrics}/></button><button title="Recorded workspace events. Open Tape for the full history." onClick={()=>setView('tape')}><Activity size={13}/> <RollingNumber value={ws.activity.length} label={`${ws.activity.length} events`}/> EVENTS</button><button className="hot" title="Incidents with derived heat above 80. Open the Floor to inspect them." onClick={()=>setView('deck')}><Flame size={13}/> {visibleIncidents.filter(i=>effectiveHeat(i,ws.signals,ws.activity)>80).length} HOT</button>{!online&&<span className="xf-offline-badge" role="status"><WifiOff size={12}/> OFFLINE — LOCAL WORK CONTINUES</span>}<button className={windowSession.enabled?'xf-windowed-on':''} aria-pressed={windowSession.enabled} title="Windowed mode: floating Blackbox/room windows over the current room (opt-in per session)" onClick={toggleWindowedMode}><AppWindow size={13}/> {windowSession.enabled?'WINDOWED':'WINDOWS'}</button></div>
      <div className="xf-spatial-zone"><small>SPATIAL ORGANIZER</small><GlobalSpatialToggle plasma={plasma}/></div>
      <button className="xf-tour-replay" data-xfactor-tour-button="true" onClick={()=>setTutorialOpen(true)}><b>?</b><span>TOUR</span></button>
      <button className="xf-help-btn" aria-label="Open command help" onClick={()=>setHelpOpen(true)}>HELP</button>
      <button className="xf-account-btn" onClick={()=>setAccount(true)}>{IS_DEMO?'DEMO':authUser?authUser.email?.split('@')[0]:'LOCAL'}<span>{IS_DEMO?'NO SYNC':authUser?'SYNCED':supabaseConfigured?'SIGN IN':'LOCAL'}</span></button>
      <button className="xf-command" onClick={()=>{setPalette(true);setPaletteQuery('');setPaletteActive(0);}}><Command size={14}/> COMMAND <kbd>CTRL K</kbd></button>
    </header>

    <aside className="xf-rail">
      <button className={`rail-x ${view==='deck'?'active':''}`} onClick={()=>setView('deck')}><span>×</span><small>FLOOR</small></button>
      <button className={`rail-x ${view==='piles'?'active':''}`} onClick={()=>setView('piles')}><Boxes/><small>PILES</small></button>
      <button className={`rail-x ${view==='signal'?'active':''}`} onClick={()=>setView('signal')}><Radio/><small>SIGNAL</small></button>
      <button className={`rail-x ${view==='vault'?'active':''}`} title="Vault: files, references, code, captures, and offline browser material." onClick={()=>setView('vault')}><Archive/><small>VAULT</small></button>
      <button className={`rail-x ${view==='tape'?'active':''}`} title="Tape: append-only operational history." onClick={()=>setView('tape')}><History/><small>TAPE</small></button>
      <button className={`rail-x ${view==='trash'?'active':''}`} title="Trash: soft-deleted items, restorable for 30 days." onClick={()=>setView('trash')}><Trash2/><small>TRASH</small>{trashedEntities(ws).length>0&&<em className="rail-count-badge">{trashedEntities(ws).length}</em>}</button>
      {IS_DEMO && <button className={`rail-x ${view==='sample'?'active':''}`} title="Signal Garden sample project: read its files and run the in-browser preview." onClick={()=>setView('sample')}><Play/><small>SAMPLE</small><em className="rail-demo-badge">DEMO</em></button>}
      <div className="rail-grow"/>
      <div className="rail-dev-label">SUITE</div>
      <button className={`rail-x ${view==='fabrix'?'active':''}`} title={isSurfaceLocked('fabrix')?'fabriX Suite: desktop feature, locked in the web demo.':'fabriX Hub, products, projects, artifacts and workflows.'} onClick={()=>setView('fabrix')}><Link2/><small>fabriX</small>{isSurfaceLocked('fabrix')&&<em className="rail-demo-badge">LOCKED</em>}</button>
      <div className="rail-dev-label">DEV</div>
      <button className={`rail-x ${view==='files'?'active':''}`} title={isSurfaceLocked('files')?'Files: desktop feature, locked in the web demo.':isTauri()?'Experimental local file explorer.':'Files: desktop capability — the web build shows what the Windows app unlocks.'} onClick={()=>setView('files')}><FolderTree/><small>FILES</small>{isSurfaceLocked('files')?<em className="rail-demo-badge">LOCKED</em>:!isTauri()&&<em className="rail-desktop-badge">DESKTOP</em>}</button>
      <button className={`rail-x ${view==='browser'?'active':''}`} title={isSurfaceLocked('browser')?'Browser: desktop feature, locked in the web demo.':'Research browser, bookmarks, capture, and Vault tools.'} onClick={()=>setView('browser')}><Globe2/><small>BROWSER</small>{isSurfaceLocked('browser')&&<em className="rail-demo-badge">LOCKED</em>}</button>
      <button className="rail-x" title={isSurfaceLocked('lab')?'Design Lab: desktop feature, locked in the web demo.':'Design Lab projects and creative tools.'} onClick={openStudio}><Hammer/><small>LAB</small>{isSurfaceLocked('lab')&&<em className="rail-demo-badge">LOCKED</em>}</button>
      <button className={`rail-x ${view==='terminal'?'active':''}`} title={isSurfaceLocked('terminal')?'Build Workbench + Terminal: desktop feature, locked in the web demo.':'Project Cockpit: code, preview, terminal, Git, search, and problems.'} onClick={()=>setView('terminal')}><TerminalSquare/><small>BUILD</small>{isSurfaceLocked('terminal')&&<em className="rail-demo-badge">LOCKED</em>}</button>
      <button className={`rail-x ${view==='settings'?'active':''}`} title="xFactor.OS system settings." onClick={()=>setView('settings')}><Settings/><small>SETTINGS</small></button>
    </aside>

    <SpatialRoomProvider plasma={plasma} room={view === 'sample' ? 'deck' : view}><main className="xf-main" ref={mainRef}>
      {labLockedOpen && <div className="xf-demo-lab-overlay"><LockedRoom surface="lab" onClose={()=>setLabLockedOpen(false)}/></div>}
      {view==='deck' && <>
        <section className="xf-floor-panel">
          <div className="xf-section-head"><div><span className="kicker">THE FLOOR //</span><h1>EVERYTHING, EVERYWHERE.</h1><p>The studio after an explosion — except every piece knows exactly where it belongs.</p>{demoWorkspace && <span className="xf-demo-workspace-chip"><DemoTag/> {DEMO_COPY.seededWorkspace} · {DEMO_COPY.quotaLabel(demoQuota.used, demoQuota.limit)}</span>}</div>
            <div className="xf-floor-actions">{IS_DEMO && <button onClick={()=>setView('sample')}><Play size={14}/> SAMPLE PROJECT</button>}<button onClick={saveLayout}><Save size={14}/> SAVE DAMAGE</button><button onClick={organize}><Layers3 size={14}/> STACK IT</button><button onClick={scatter}><Shuffle size={14}/> RIOT MODE</button><button className="pink" onClick={()=>addIncident()}><Plus size={14}/> THROW SOMETHING IN</button></div>
          </div>
          {liveLayouts(ws).length>0 && <div className="xf-layout-strip"><span>SAVED DAMAGE:</span>{liveLayouts(ws).slice(0,8).map(l=><div className="saved-layout" key={l.id}><button onClick={()=>restoreLayout(l.id)}>{l.name}</button><button title="Forget layout" aria-label={`Forget layout ${l.name}`} onClick={()=>deleteLayout(l.id)}><X size={10}/></button></div>)}{liveLayouts(ws).length>8&&<button className="xf-all-layouts-btn" onClick={()=>setLayoutsOpen(true)}>ALL LAYOUTS ({liveLayouts(ws).length})</button>}{liveLayouts(ws).length<=8&&<button className="xf-all-layouts-btn" onClick={()=>setLayoutsOpen(true)}>ALL LAYOUTS</button>}</div>}
          <div className={`xf-floor ${dragPreview?'is-dragging':''} ${longPressId?'has-long-press':''}`} ref={floorRef} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel}>
            {wallpaperUrl&&<div className="xf-wallpaper" aria-hidden="true"><img src={wallpaperUrl} alt=""/><i/></div>}
            <div className="tape tape-a">DO NOT CLEAN THIS UP</div><div className="tape tape-b">SYSTEM ≠ ORDER</div>
            {visibleIncidents.length===0 && <div className="xf-first-run"><img className="xf-brand-art" src="/xfactor-mask.jpeg" alt="xFactor mask — pink-and-black hooded figure with X eyes and a stitched mouth"/><span>FIRST IMPACT //</span><h2>YOUR FLOOR IS EMPTY.</h2><p>Throw in a project, obsession, experiment, or problem. It becomes an Incident you can drag, pile, capture into, and tear apart without losing the underlying structure.</p><button onClick={()=>addIncident()}><Plus size={14}/> THROW IN YOUR FIRST INCIDENT</button><small>HOTWIRE captures thoughts instantly. CTRL/CMD + K opens the Command Deck.</small></div>}
            {visibleIncidents.map(s=>{const basePos=ws.positions[s.id]??{x:20,y:20,rotation:0};const pos=dragPreview?.id===s.id?{...basePos,x:dragPreview.x,y:dragPreview.y}:basePos;const tasks=liveSignals(ws).filter(sig=>sig.incidentId===s.id&&sig.type==='task');const open=tasks.filter(t=>!t.done).length;const done=tasks.filter(t=>t.done).length;const bundle=bundleBadge(ws,'incident',s.id);const heat=effectiveHeat(s,ws.signals,ws.activity);return <SpatialSurface as="article" group="floor-incidents" spatialId={s.id} spatialDraggable={plasma.active} onSpatialJoin={other=>linkBundle('incident',s.id,other)} key={s.id} role="button" tabIndex={0} aria-label={`${s.name} — open incident dossier`} data-incident-id={s.id} className={`xf-shard ${selectedIds.includes(s.id)?'selected':''} ${focusedCardId===s.id?'kb-focused':''} ${dragPreview?.id===s.id?'dragging':''} ${longPressId===s.id?'long-pressing':''} ${cardMenu?.incidentId===s.id?'long-pressed':''} status-${s.status.toLowerCase()} priority-${s.priority.toLowerCase()}`} style={{left:`${pos.x}%`,top:`${pos.y}%`,transform:plasma.mode==='normal'?`rotate(${pos.rotation}deg)`:undefined}} onPointerDown={plasma.active?undefined:e=>pointerDown(e,s.id)} onKeyDown={e=>cardKeyDown(e,s.id)} onFocus={()=>setFocusedCardId(s.id)} onContextMenu={e=>cardContextMenu(e,s.id)}>
              <div className="shard-inner">{bundle&&<span className="spatial-bundle-badge" style={{'--bundle-color':bundle.color} as React.CSSProperties}>{bundle.name}</span>}<div className="shard-pin"/><div className="shard-top"><span>{s.kind} {s.demoSeed && <DemoTag/>}</span><Grip size={15}/></div><h2>{s.name}</h2><p>{s.tagline}</p><div className="shard-meter" role="img" aria-label={`Heat ${heat} percent${s.heatOverride!==undefined?' (manual override)':' (derived)'}`}><i style={{width:`${heat}%`}}/></div><footer><b>{s.status}</b><span>{open} OPEN</span><span>{done} DONE</span>{s.pileIds.length>0&&<span>{s.pileIds.length} PILE</span>}</footer></div>
            </SpatialSurface>})}
            <svg className="xf-scribble" viewBox="0 0 1000 600" preserveAspectRatio="none"><path d="M74 380 C190 250 248 520 420 365 S690 210 895 360"/><path d="M520 80 C580 170 480 230 640 270"/></svg>
          </div>
        </section>
        <section className="xf-lower-grid"><Blackbox key={chosen?.id ?? 'none'} chosen={chosen} ws={ws} onChange={updateIncident} onEditDirty={markDirty} onArchive={archiveIncident} onDelete={removeIncident} onSignal={updateSignal} onAddSignal={(type,text)=>addCapture(type,text)} onToggleRelation={toggleRelation} onNavigate={target=>{if(target==='lab')openStudio();else setView(target);}} onAttach={assetId=>{if(chosen)attachAsset(assetId,chosen.id);}} onDetach={detachAsset} onOpenSample={IS_DEMO ? ()=>setView('sample') : undefined}/><SignalMini ws={ws} onOpenSignal={()=>setView('signal')}/></section>
      </>}

      {view==='piles' && <section className="xf-page"><div className="xf-section-head"><div><span className="kicker">PILES //</span><h1>ORGANIZED DISORGANIZATION.</h1><p>Collections can overlap. Membership never replaces the underlying Incident.</p></div><button className="xf-big-action" onClick={createPileFromSelection}><FolderPlus size={15}/> PILE SELECTED ({selectedIds.length})</button></div>
        <div className="pile-grid">{livePiles(ws).length===0?<Empty label="NO PILES YET" detail="Shift-click multiple incidents on The Floor, then pile them together."/>:livePiles(ws).map(p=><SpatialSurface as="article" group="pile-cards" spatialId={p.id} spatialDraggable={plasma.active} className="pile-card" key={p.id}><div className="pile-stamp">{p.stamp} {p.demoSeed && <DemoTag/>}</div><div className="pile-head"><h2 contentEditable={!(demoWorkspace && p.demoSeed)} suppressContentEditableWarning onBlur={e=>{if(demoWorkspace&&p.demoSeed){e.currentTarget.textContent=p.name;setNotice(DEMO_COPY.seededLocked);return;}patch(w=>({...w,piles:w.piles.map(x=>x.id===p.id?{...x,name:e.currentTarget.textContent||x.name}:x)}))}}>{p.name}</h2><button disabled={demoWorkspace && p.demoSeed} title={demoWorkspace && p.demoSeed ? 'Seeded demo piles are reset-only' : 'Remove pile'} onClick={()=>removePile(p.id)}><Trash2 size={13}/></button></div><div className="pile-count">{liveIncidents(ws).filter(i=>i.pileIds.includes(p.id)&&!i.archived).length} INCIDENTS</div><button className="pile-toggle" onClick={()=>togglePile(p.id)}>{p.collapsed?'EXPLODE PILE':'COLLAPSE PILE'}</button>{!p.collapsed&&<div className="pile-members">{liveIncidents(ws).filter(i=>i.pileIds.includes(p.id)&&!i.archived).map(i=><div className="pile-member" key={i.id}><button onClick={()=>{selectIncident(i.id);setView('deck')}}>{i.name} {i.demoSeed && <DemoTag/>}</button><button title="Remove from pile" onClick={()=>toggleIncidentPile(i.id,p.id)}><FolderMinus size={12}/></button></div>)}</div>}</SpatialSurface>)}</div>
      </section>}

      {view==='signal' && <PlasmaSignalWorkspace
      signals={liveSignals(ws)}
      incidents={visibleIncidents}
      selectedIncidentId={chosen?.id}
      query={signalQuery}
      onQueryChange={setSignalQuery}
      onUpdate={updateSignal}
      onDelete={deleteSignal}
      plasma={plasma}
      metrics={metrics}
      digest={digest}
      onOpenIncident={openIncident}
      onBundle={(firstId,secondId)=>linkBundle('signal',firstId,secondId)}
      demoWorkspace={demoWorkspace}
    />}

{view==='vault' && <section className={`xf-page xf-vault-dropzone ${vaultDragOver?'is-dragover':''}`} onDragOver={e=>{e.preventDefault();setVaultDragOver(true);}} onDragLeave={e=>{if(e.currentTarget===e.target)setVaultDragOver(false);}} onDrop={e=>{e.preventDefault();setVaultDragOver(false);void handleVaultDrop(e.dataTransfer.files);}}><div className="xf-section-head"><div><span className="kicker">BLACK VAULT //</span><h1>BURY IT WITH COORDINATES.</h1><p>Files, links, Design Lab documents, and references stay attached to the work that made them matter. Drop files here to vault them — drop a .xfactor-backup.json to restore it (preview first, always).</p></div><div className="xf-floor-actions"><button onClick={()=>fileRef.current?.click()}><Upload size={14}/> IMPORT FILES</button><button onClick={()=>setVaultArchived(v=>!v)}>{vaultArchived?<Eye size={14}/>:<EyeOff size={14}/>} {vaultArchived?'ACTIVE':'ARCHIVED'}</button></div></div>{dropDock&&<div className="xf-drop-dock" role="status">DOCKED // {dropDock}</div>}{vaultDragOver&&<div className="xf-drop-hint" aria-hidden="true">DROP TO VAULT — BACKUPS OPEN THE RESTORE PREVIEW</div>}<div className="vault-search"><Search size={14}/><input value={vaultQuery} onChange={e=>setVaultQuery(e.target.value)} placeholder="SEARCH THE VAULT..."/></div><div className="vault-categories" aria-label="Vault categories">{([
          ['all','ALL'],['browser','BROWSER'],['code','CODE + COMPONENTS'],['images','IMAGES'],['media','AUDIO + VIDEO'],['links','LINKS'],['studio','LAB'],['files','LOCAL FILES']
        ] as Array<[VaultCategory,string]>).map(([value,label])=><button title={value==='browser'?'Bookmarks, offline pages, captured sites and browser assets':value==='code'?'Code, captured components and site-project captures':`Show ${label.toLowerCase()} in the Vault`} className={vaultCategory===value?'active':''} key={value} onClick={()=>setVaultCategory(value)}>{label}</button>)}</div><div className="vault-add"><Archive size={15}/><input value={assetDraft} onChange={e=>setAssetDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')addAssetDraft()}} placeholder="PASTE A URL OR NAME A REFERENCE..."/><button onClick={addAssetDraft}>VAULT IT</button></div><div className="vault-grid">{vaultAssets.length===0?<Empty label={vaultArchived?'NO ARCHIVED ASSETS':'VAULT IS EMPTY'} detail="Import files, paste a URL, capture browser material, or create something in Design Lab."/>:vaultAssets.map(a=><AssetCard key={a.id} spatial={plasma.active} onBundle={other=>linkBundle('asset',a.id,other)} asset={a} incidentName={ws.incidents.find(i=>i.id===a.incidentId)?.name} onPatch={changes=>patchAsset(a,changes)} onDelete={()=>deleteAsset(a)} onStudio={openStudio} demoWorkspace={demoWorkspace} onOpenSample={IS_DEMO ? ()=>setView('sample') : undefined}/>)}</div></section>}

      {view==='tape' && <section className="xf-page"><div className="xf-section-head"><div><span className="kicker">TAPE //</span><h1>THE MESS HAS A MEMORY.</h1><p>Append-only operational history. Delete entries carry a Restore action while the item sits in Trash (30 days). Repeated incident edits coalesce into one entry per editing session.</p></div><div className="xf-floor-actions"><button onClick={exportActivity}><Download size={14}/> EXPORT ACTIVITY</button><button onClick={()=>void exportBackup()}><Download size={14}/> BACKUP WORKSPACE</button><button onClick={()=>importRef.current?.click()}><Upload size={14}/> RESTORE BACKUP</button></div></div><div className="tape-ledger">{ws.activity.length===0?<Empty label="NO TAPE YET" detail="Your actions will start leaving a trail here."/>:ws.activity.map(a=>{const restorable=a.entityKind&&a.entityId&&isEntityTrashed(ws,a.entityKind,a.entityId);return <SpatialSurface as="article" group="tape-ledger" spatialId={a.id} spatialDraggable={plasma.active} key={a.id}><span>{relative(a.createdAt)} AGO</span><b>{a.type.toUpperCase()} {a.demoSeed && <DemoTag/>}</b><p>{a.label}{a.editCount&&a.editCount>1?` ×${a.editCount} edits`:''}</p><small>{a.incidentId?ws.incidents.find(i=>i.id===a.incidentId)?.name??'FORMER INCIDENT':'SYSTEM'}</small>{restorable?<button className="tape-restore" onClick={()=>restoreFromTape(a.entityKind!,a.entityId!)}><RotateCcw size={11}/> RESTORE FROM TRASH</button>:a.incidentId&&liveIncidents(ws).some(i=>i.id===a.incidentId)?<button className="tape-restore" onClick={()=>openIncident(a.incidentId!)}><Crosshair size={11}/> OPEN INCIDENT</button>:null}</SpatialSurface>})}</div></section>}

      {view==='trash' && <section className="xf-page"><div className="xf-section-head"><div><span className="kicker">TRASH //</span><h1>DELETED, NOT GONE — YET.</h1><p>Soft-deleted items keep their relations, pile membership, positions, and Vault files. Restore returns them exactly. After 30 days they are permanently removed. Ctrl+Z undoes the last delete from anywhere outside a text field.</p></div><div className="xf-floor-actions"><button onClick={performUndo} disabled={!peekUndo(undoStack)}><Undo2 size={14}/> UNDO LAST DELETE</button></div></div>
        <div className="xf-trash-list">{trashedEntities(ws).length===0?<Empty label="TRASH IS EMPTY" detail="Deletes land here for 30 days before they are gone for good."/>:trashedEntities(ws).map(item=><article className="xf-trash-row" key={`${item.kind}-${item.id}`}>
          <div><small>{item.kind.toUpperCase()} // DELETED {relative(item.deletedAt)} AGO</small><b>{item.name}</b><span>{item.daysRemaining} DAY{item.daysRemaining===1?'':'S'} LEFT BEFORE PERMANENT REMOVAL</span></div>
          <div className="xf-trash-actions"><button onClick={()=>restoreFromTape(item.kind,item.id)}><RotateCcw size={12}/> RESTORE</button><button className="danger" onClick={()=>requestDestructive({title:'DELETE FOREVER?',body:`${item.name} will be permanently removed${item.kind==='asset'?' including its Vault file':''}. This cannot be undone.`,confirmLabel:'DELETE FOREVER',onConfirm:()=>{patch(p=>permanentlyDeleteEntity(p,item.kind,item.id));setNotice(`PERMANENTLY DELETED ${item.name}`);}})}><Trash2 size={12}/> DELETE FOREVER</button></div>
        </article>)}</div>
      </section>}

      {view==='fabrix' && (isSurfaceLocked('fabrix') ? <LockedRoom surface="fabrix"/> : <LazyRoom label="FABRIX BRIDGE" load={() => import('./FabrixSuiteRoom')} fallback={<DeferredRoom label="FABRIX BRIDGE"/>}>{FabrixSuiteRoom=><FabrixSuiteRoom workspace={ws} currentIncident={chosen} onNotice={setNotice}/>}</LazyRoom>)}

      {view==='files' && (isSurfaceLocked('files') ? <LockedRoom surface="files"/> : <LazyRoom label="FILES" load={() => import('./FileExplorerRoom')} fallback={<DeferredRoom label="FILES"/>}>{FileExplorerRoom=><FileExplorerRoom/>}</LazyRoom>)}

      {view==='browser' && (isSurfaceLocked('browser') ? <LockedRoom surface="browser"/> : <LazyRoom label="BROWSER" load={() => import('./BrowserRoom')} fallback={<DeferredRoom label="BROWSER"/>}>{BrowserRoom=><BrowserRoom onVaultReference={(name,url,kind='link',tags=[])=>{const asset=newAsset(name,kind,url,chosen?.id,'reference');asset.tags=tags;patch(p=>({...p,assets:[asset,...p.assets],activity:[event('asset','Browser reference vaulted',chosen?.id),...p.activity]}));setNotice('SAVED TO VAULT')}} onVaultBlob={async(name,blob,kind,tags=[])=>{const id=crypto.randomUUID(),blobKey='file-'+id;await putAssetBlob(blobKey,blob);const asset=newAsset(name,kind,undefined,chosen?.id,'file');asset.id=id;asset.blobKey=blobKey;asset.mime=blob.type;asset.size=blob.size;asset.tags=tags;patch(p=>({...p,assets:[asset,...p.assets],activity:[event('asset','Browser capture vaulted',chosen?.id),...p.activity]}));setNotice('CAPTURE SAVED TO VAULT')}} onOpenVault={()=>setView('vault')}/>}</LazyRoom>)}

      {view==='sample' && IS_DEMO && <DemoSampleProject onBack={()=>setView('deck')}/>}

      {view==='settings' && <LazyRoom label="SETTINGS" load={() => import('./SettingsRoom')} fallback={<DeferredRoom label="SETTINGS"/>}>{SettingsRoom=><SettingsRoom workspace={ws} appVersion={APP_VERSION} onRestoreWorkspace={(restored:WorkspaceState)=>{if(demoWorkspace){setDemoLimitPrompt({title:'RESTORE IS OFF IN THE SEEDED DEMO',body:'Restore points and backup restores would replace the seeded demo workspace. Reset demo data restores the seed; the full build or desktop app handles real restores.'});return;}setWs(restored);setSelectedIds(restored.selectedIncidentId?[restored.selectedIncidentId]:[]);}} onNotice={setNotice} onSuccess={setSuccess}/>}</LazyRoom>}

      {view==='terminal' && (isSurfaceLocked('terminal') ? <LockedRoom surface="terminal"/> : <section className="xf-page xf-terminal-page"><div className="xf-section-head"><div><span className="kicker">WORKBENCH //</span><h1>BUILD THE INCIDENT.</h1><p>Code, run, preview and debug without dropping the project context. The active Incident owns this Workbench; the shared runtime keeps the project and terminal in the same environment.</p></div></div><div className="dev-spatial-shell"><LazyRoom label="WORKBENCH" load={() => import('./DeveloperWorkbench')} fallback={<DeferredRoom label="WORKBENCH"/>}>{DeveloperWorkbench=><DeveloperWorkbench
  active
  projectId={chosen?.id}
  projectName={chosen?.name}
  projectStatus={chosen?.status}
  projectPriority={chosen?.priority}
  nextMove={chosen?.nextMove}
  openSignals={chosen ? liveSignals(ws).filter(signal => signal.incidentId === chosen.id && !signal.done).length : 0}
  taskCount={chosen ? liveSignals(ws).filter(signal => signal.incidentId === chosen.id && signal.type === 'task' && !signal.done).length : 0}
  assetCount={chosen ? liveAssets(ws).filter(asset => asset.incidentId === chosen.id && !asset.archived).length : 0}
/>}</LazyRoom></div></section>)}
    </main></SpatialRoomProvider>

    {windowSession.enabled&&<WindowLayer
      windows={windowSession.windows}
      recasting={plasma.transitioning}
      bounds={mainBounds()}
      onFocus={id=>setWindowSession(prev=>({...prev,windows:bringToFront(prev.windows,id)}))}
      onMinimize={id=>setWindowSession(prev=>({...prev,windows:minimizeWindow(prev.windows,id)}))}
      onRestore={id=>setWindowSession(prev=>({...prev,windows:restoreWindow(prev.windows,id)}))}
      onClose={id=>setWindowSession(prev=>({...prev,windows:closeWindow(prev.windows,id)}))}
      onRectCommit={(id,rect)=>setWindowSession(prev=>({...prev,windows:setWindowRect(prev.windows,id,rect)}))}
      renderContent={win=>renderWindowContent(win)}
    />}

    {m6Settings.commandFab&&<div className={`xf-speed-dial ${speedDialOpen?'is-open':''}`}>
      {speedDialOpen&&<div className="xf-speed-dial-actions" role="menu" aria-label="Quick actions">
        <button role="menuitem" style={{transitionDelay:'0ms'}} onClick={()=>{setSpeedDialOpen(false);setPalette(true);setPaletteQuery('');setPaletteActive(0);}}><Command size={13}/> COMMAND DECK</button>
        <button role="menuitem" style={{transitionDelay:'100ms'}} onClick={()=>{setSpeedDialOpen(false);addIncident();}}><Plus size={13}/> NEW INCIDENT</button>
        <button role="menuitem" style={{transitionDelay:'200ms'}} onClick={()=>{setSpeedDialOpen(false);setHelpOpen(true);}}><Search size={13}/> COMMAND HELP</button>
        <button role="menuitem" style={{transitionDelay:'300ms'}} onClick={()=>{setSpeedDialOpen(false);setTutorialOpen(true);}}><Sparkles size={13}/> TAKE THE TOUR</button>
      </div>}
      <button className={`xf-command-fab ${palette?'active':''}`} title="Quick actions (Ctrl/Cmd + K opens the Command Deck)" aria-label={speedDialOpen?'Close quick actions':'Open quick actions'} aria-expanded={speedDialOpen} onClick={()=>setSpeedDialOpen(v=>!v)}><span className="xf-fab-plus" aria-hidden="true">+</span><span>{speedDialOpen?'CLOSE':'COMMAND'}</span></button>
    </div>}

    <div className="xf-hotwire"><Zap size={17}/><b>HOTWIRE</b><input value={capture} onChange={e=>setCapture(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')addCapture('spark')}} placeholder={chosen?`THROW A THOUGHT INTO ${chosen.name}...`:'THROW A THOUGHT INTO THE SYSTEM...'}/><button onClick={()=>addCapture('task')}>TASK</button><button onClick={()=>addCapture('note')}>NOTE</button><button onClick={()=>addCapture('link')}><Link2 size={11}/></button><button onClick={()=>addCapture('spark')}>BURN IT IN</button></div>

    {backupOverCap&&<Dialog label="Backup too large" role="alertdialog" onBackdropMouseDown={()=>setBackupOverCap(null)}><div className="palette-divider">BACKUP TOO LARGE FOR ONE FILE</div><p>Vault files total {(backupOverCap.totalBytes/1024/1024).toFixed(1)} MB; a single backup file holds up to {(backupOverCap.capBytes/1024/1024).toFixed(0)} MB of files. Nothing was exported — backups are never silently truncated. Largest files: {backupOverCap.largest.map(f=>`${f.name} (${(f.size/1024/1024).toFixed(1)} MB)`).join(', ')||'none recorded'}. Remove or archive large Vault files, or export metadata only (workspace structure without the files themselves).</p><div><button onClick={exportMetadataOnlyBackup}>EXPORT METADATA ONLY (NO FILES)</button> <button onClick={()=>setBackupOverCap(null)}>CANCEL</button></div></Dialog>}
    {importPreview&&<Dialog label="Restore backup preview" onBackdropMouseDown={()=>setImportPreview(null)}><div className="palette-divider">RESTORE THIS BACKUP?</div><p>Exported {importPreview.preview.exportedAt} by xFactor.OS {importPreview.preview.appVersion}. Contains {importPreview.preview.counts.incidents} incidents, {importPreview.preview.counts.assets} assets, {importPreview.preview.counts.piles} piles, {importPreview.preview.counts.signals} signals, {importPreview.preview.blobCount} Vault files ({(importPreview.preview.blobBytes/1024/1024).toFixed(1)} MB), {importPreview.preview.spatialOffsetCount} spatial offsets, and {importPreview.preview.studioDocCount} Studio documents. Restoring replaces the current workspace; a snapshot of the current workspace is saved first, and files orphaned by the replaced workspace are cleaned up.</p>{importPreview.preview.legacy&&<p role="alert">THIS IS AN OLDER METADATA-ONLY BACKUP: VAULT FILES ARE NOT INSIDE IT. ASSETS WHOSE FILES ARE MISSING ON THIS DEVICE WILL SHOW AS FILE MISSING.</p>}<div><button onClick={()=>void confirmImport()}>RESTORE BACKUP</button> <button onClick={()=>setImportPreview(null)}>CANCEL</button></div></Dialog>}
    {layoutsOpen&&<Dialog label="All saved layouts" onBackdropMouseDown={()=>setLayoutsOpen(false)}>
      <div className="palette-divider">ALL LAYOUTS // {liveLayouts(ws).length} SAVED</div>
      <div className="xf-layouts-list">
        {liveLayouts(ws).length===0?<p>No saved layouts yet. SAVE DAMAGE on the Floor captures the current arrangement.</p>:liveLayouts(ws).map(l=>(
          <div className="xf-layout-row" key={l.id}>
            <CommitInput identity={`layout:${l.id}`} value={l.name} onCommit={value=>renameLayout(l.id,value)} ariaLabel={`Rename layout ${l.name}`}/>
            <span>{Object.keys(l.positions).length} CARDS</span>
            <button onClick={()=>{restoreLayout(l.id);setLayoutsOpen(false);}}>RESTORE</button>
            <button aria-label={`Forget layout ${l.name}`} onClick={()=>deleteLayout(l.id)}><Trash2 size={12}/></button>
          </div>
        ))}
      </div>
      <div><button onClick={()=>setLayoutsOpen(false)}>CLOSE</button></div>
    </Dialog>}
    {account&&(IS_DEMO
      ? <Dialog label="Account in the web demo" onBackdropMouseDown={()=>setAccount(false)} className="xf-account-panel" backdropClassName="xf-palette-backdrop account-backdrop"><button className="account-close" aria-label="Close account panel" onClick={()=>setAccount(false)}><X size={14}/></button><DemoAccountNotice/></Dialog>
      : <AccountPanel onClose={()=>setAccount(false)}/>)}
    {helpOpen&&<HelpOverlay onClose={()=>setHelpOpen(false)}/>}
    {tutorialOpen&&<TutorialOverlay onClose={()=>setTutorialOpen(false)}/>}
    {cardMenu&&<CardContextMenu menu={cardMenu} incidentName={ws.incidents.find(i=>i.id===cardMenu.incidentId)?.name??'INCIDENT'} selectedCount={selectedIds.length} onOpen={()=>openIncident(cardMenu.incidentId)} onOpenInWindow={()=>{selectIncident(cardMenu.incidentId);openFloatingWindow('blackbox',cardMenu.incidentId);}} onArchive={()=>archiveIncident(cardMenu.incidentId)} onDelete={()=>removeIncident(cardMenu.incidentId)} onPileSelection={createPileFromSelection} onClose={()=>setCardMenu(null)}/>}
    {palette&&<Dialog label="Command Deck" onBackdropMouseDown={()=>setPalette(false)} initialFocusSelector=".palette-input input">
      <div className="palette-input"><Search size={18}/><input
        value={paletteQuery}
        role="combobox"
        aria-expanded="true"
        aria-controls="xf-palette-listbox"
        aria-activedescendant={paletteOptions[paletteActive] ? `xf-palette-option-${paletteOptions[paletteActive].id}` : undefined}
        aria-label="Command Deck — type what you want to do"
        onChange={e=>{setPaletteQuery(e.target.value);setPaletteActive(0);setPaletteError(null);}}
        onKeyDown={paletteKeyDown}
        placeholder="TYPE WHAT YOU WANT TO DO..."
      /><kbd>ESC</kbd></div>
      {paletteError&&<div className="palette-error" role="alert">{paletteError}</div>}
      <div id="xf-palette-listbox" role="listbox" aria-label="Commands and results">
        {commandGroups.map(section=><div className="palette-group" key={section.group}><div className="palette-divider" aria-hidden="true">{section.group}</div>{section.items.map(c=>{const optionIndex=paletteOptions.findIndex(o=>o.id===`cmd-${section.group}-${c.label}`);return <button role="option" id={`xf-palette-option-cmd-${section.group}-${c.label}`} aria-selected={optionIndex===paletteActive} className={`palette-row ${optionIndex===paletteActive?'is-active':''}`} key={c.label} onMouseEnter={()=>setPaletteActive(optionIndex)} onClick={()=>{const grammar=(c as PaletteCommand).grammar;if(grammar){noteCommandUse(grammar);dispatchCommand(commandDispatch,parseCommand(grammar));}else command(c.label);}}><c.icon/>{c.label}<span>{c.hint}</span></button>;})}</div>)}
        {entityResults.length>0&&<div className="palette-divider" aria-hidden="true">FOUND IN THE MESS</div>}
        {entityResults.map(r=>{const optionIndex=paletteOptions.findIndex(o=>o.id===`ent-${r.kind}-${r.id}`);return <button role="option" id={`xf-palette-option-ent-${r.kind}-${r.id}`} aria-selected={optionIndex===paletteActive} className={`palette-row entity ${optionIndex===paletteActive?'is-active':''}`} key={`${r.kind}-${r.id}`} onMouseEnter={()=>setPaletteActive(optionIndex)} onClick={()=>openEntity(r)}><Crosshair/>{r.label}<span>{r.kind}</span></button>;})}
        {paletteOptions.length===0&&<div className="palette-empty" role="status">NOTHING MATCHES. TRY “OPEN VAULT” OR “FIND AUDIO”.</div>}
      </div>
      <div className="palette-foot">TRY: “TASK CALL SUPPLIER DUE FRIDAY”, “PILE MONSTER X WITH DESIGN LAB”, “OPEN MONSTER X”, “CAPTURE A THOUGHT”, “?” FOR HELP</div>
    </Dialog>}
  </div>;
}

function CommitInput({identity,value,onCommit,onDirty,className,placeholder,ariaLabel,readOnly=false}:{identity:string;value:string;onCommit:(value:string)=>void;onDirty?:()=>void;className?:string;placeholder?:string;ariaLabel?:string;readOnly?:boolean}) {
  const field = useCommittedField(identity, value, onCommit, { onDirty });
  return <input className={className} value={field.value} placeholder={placeholder} aria-label={ariaLabel} readOnly={readOnly} title={readOnly?'Seeded demo content is reset-only':undefined} onChange={e=>field.setValue(e.target.value)} onBlur={field.commitNow} onKeyDown={e=>{if(e.key==='Enter')field.commitNow()}}/>;
}

function CommitTextarea({identity,value,onCommit,onDirty,className,placeholder,readOnly=false}:{identity:string;value:string;onCommit:(value:string)=>void;onDirty?:()=>void;className?:string;placeholder?:string;readOnly?:boolean}) {
  const field = useCommittedField(identity, value, onCommit, { onDirty });
  return <textarea className={className} value={field.value} placeholder={placeholder} readOnly={readOnly} title={readOnly?'Seeded demo content is reset-only':undefined} onChange={e=>field.setValue(e.target.value)} onBlur={field.commitNow}/>;
}

function Blackbox({chosen,ws,onChange,onEditDirty,onArchive,onDelete,onSignal,onAddSignal,onToggleRelation,onNavigate,onAttach,onDetach,onOpenSample}:{chosen?:Incident;ws:WorkspaceState;onChange:(id:string,c:Partial<Incident>)=>void;onEditDirty:(id:string)=>void;onArchive:(id:string)=>void;onDelete:(id:string)=>void;onSignal:(id:string,c:Partial<Signal>)=>void;onAddSignal:(type:SignalType,text:string)=>boolean;onToggleRelation:(a:string,b:string)=>void;onNavigate:(target:'vault'|'lab'|'signal')=>void;onAttach:(assetId:string)=>void;onDetach:(assetId:string)=>void;onOpenSample?:()=>void}) {
  const [draft,setDraft]=useState('');
  const [tasksExpanded,setTasksExpanded]=useState(false);
  const [relationsExpanded,setRelationsExpanded]=useState(false);
  const [relationQuery,setRelationQuery]=useState('');
  const [heatDraft,setHeatDraft]=useState<number|null>(null);
  if(!chosen)return <SpatialSurface className="xf-blackbox" group="deck-lower"><Empty label="NO INCIDENT SELECTED" detail="Throw something onto the Floor."/></SpatialSurface>;
  const signals=liveSignals(ws).filter(s=>s.incidentId===chosen.id); const tasks=signals.filter(s=>s.type==='task');const open=tasks.filter(s=>!s.done).length;const done=tasks.filter(s=>s.done).length;const activity=ws.activity.filter(a=>a.incidentId===chosen.id).slice(0,6);
  const next=chosen.nextMove||tasks.find(s=>!s.done)?.text||'Ship one thing that makes the project impossible to ignore.';
  const dirty=()=>onEditDirty(chosen.id);
  const heatInfo=heatBreakdown(chosen,ws.signals,ws.activity);
  const heat=effectiveHeat(chosen,ws.signals,ws.activity);
  const heatValue=heatDraft??heat;
  const relatable=liveIncidents(ws).filter(i=>i.id!==chosen.id&&!i.archived);
  const relationMatches=relatable.filter(i=>!relationQuery||`${i.name} ${i.kind} ${i.tags.join(' ')}`.toLowerCase().includes(relationQuery.toLowerCase()));
  const visibleRelations=relationsExpanded||relationQuery?relationMatches:relationMatches.slice(0,12);
  const visibleTasks=tasksExpanded?tasks:tasks.slice(0,6);
  return <SpatialSurface className="xf-blackbox" group="deck-lower"><div className="panel-title"><Crosshair size={15}/> BLACKBOX // CURRENT INCIDENT {chosen.demoSeed && <DemoTag/>} <span>{chosen.status}</span></div><div className="incident-title"><div><CommitInput identity={`${chosen.id}:kind`} className="blackbox-kind" value={chosen.kind} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{kind:value})}/><CommitInput identity={`${chosen.id}:name`} className="blackbox-name" value={chosen.name} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{name:value})}/></div><div className="blackbox-actions">{chosen.id===DEMO_SAMPLE_INCIDENT_ID && onOpenSample && <button title="Open Signal Garden sample project" aria-label="Open Signal Garden sample project" onClick={onOpenSample}><Play size={14}/></button>}<button disabled={Boolean(ws.demoWorkspace && chosen.demoSeed)} title={ws.demoWorkspace&&chosen.demoSeed?'Seeded demo content is reset-only':'Archive incident'} aria-label="Archive incident" onClick={()=>onArchive(chosen.id)}><Archive size={14}/></button><button disabled={Boolean(ws.demoWorkspace && chosen.demoSeed)} title={ws.demoWorkspace&&chosen.demoSeed?'Seeded demo content is reset-only':'Delete incident (moves to Trash)'} aria-label="Delete incident" onClick={()=>onDelete(chosen.id)}><Trash2 size={14}/></button></div></div>{chosen.id===DEMO_SAMPLE_INCIDENT_ID && onOpenSample && <button className="xf-view-all" onClick={onOpenSample}><Play size={12}/> OPEN SAMPLE PROJECT — FILES + RUN PREVIEW</button>}{chosen.demoSeed && <p className="xf-demo-seeded-note">{DEMO_COPY.seededNote}</p>}
    <CommitTextarea identity={`${chosen.id}:tagline`} className="blackbox-tagline" value={chosen.tagline} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{tagline:value})}/><CommitTextarea identity={`${chosen.id}:description`} className="blackbox-description" value={chosen.description} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{description:value})} placeholder="WHAT IS THIS? WHY DOES IT EXIST?"/>
    <div className="incident-stats"><div><b><RollingNumber value={heat} suffix="%" label={`Heat ${heat} percent${chosen.heatOverride!==undefined?', manual override':', derived'}`}/></b><span>HEAT{chosen.heatOverride!==undefined?' (MANUAL)':' (DERIVED)'}</span></div><div><b>{open}</b><span>OPEN LOOPS</span></div><div><b>{done}</b><span>BODIES BURIED</span></div></div>
    <div className="blackbox-controls"><label>STATUS<select disabled={Boolean(ws.demoWorkspace && chosen.demoSeed)} value={chosen.status} onChange={e=>onChange(chosen.id,{status:e.target.value as IncidentStatus})}>{statusOrder.map(s=><option key={s}>{s}</option>)}</select></label><label>PRIORITY<select disabled={Boolean(ws.demoWorkspace && chosen.demoSeed)} value={chosen.priority} onChange={e=>onChange(chosen.id,{priority:e.target.value as IncidentPriority})}>{priorityOrder.map(s=><option key={s}>{s}</option>)}</select></label><label>HEAT{chosen.heatOverride!==undefined?' (MANUAL)':''}<MotionSlider ariaLabel="Heat override" value={heatValue} min={0} max={100} step={1} format={v=>`${Math.round(v)}%`} onChange={v=>{if(ws.demoWorkspace&&chosen.demoSeed)return;dirty();setHeatDraft(v);}} onCommit={()=>{if(ws.demoWorkspace&&chosen.demoSeed){setHeatDraft(null);return;}if(heatDraft!==null){onChange(chosen.id,{heatOverride:Math.round(heatDraft),heat:Math.round(heatDraft)});setHeatDraft(null);}}}/></label></div>
    <div className="heat-formula"><Tooltip text={SIGNAL_FORMULAS.heat}><span>DERIVED {heatInfo.derived}% = RECENCY {Math.round(heatInfo.recencyScore)} · LOOPS {heatInfo.openLoopScore} · PRIORITY +{heatInfo.priorityBoost} · STATUS {heatInfo.statusAdjustment>=0?'+':''}{heatInfo.statusAdjustment}</span></Tooltip>{chosen.heatOverride!==undefined&&<button onClick={()=>onChange(chosen.id,{heatOverride:undefined})}>USE DERIVED</button>}</div>
    <div className="tag-editor"><SlidersHorizontal size={12}/><CommitInput identity={`${chosen.id}:tags`} value={chosen.tags.join(', ')} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{tags:value.split(',').map(t=>t.trim().replace(/^#/,'')).filter(Boolean).slice(0,30)})} placeholder="tags, comma, separated"/></div>
    <div className="directive"><Zap size={16}/><div><small>NEXT VIOLENTLY OBVIOUS MOVE</small><CommitInput identity={`${chosen.id}:nextMove`} value={chosen.nextMove} readOnly={Boolean(ws.demoWorkspace && chosen.demoSeed)} onDirty={dirty} onCommit={value=>onChange(chosen.id,{nextMove:value})} placeholder={next}/></div></div>
    <div className="blackbox-capture"><input value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&draft.trim()&&onAddSignal('task',draft.trim()))setDraft('')}} placeholder="ADD AN OPEN LOOP..."/><button onClick={()=>{if(draft.trim()&&onAddSignal('task',draft.trim()))setDraft('')}}><Plus size={12}/> LOOP</button></div>
    {tasks.length>0&&<div className="blackbox-loops"><div className={`xf-expand ${tasksExpanded?'is-open':''}`}><div className="xf-expand-inner">{visibleTasks.map(t=><button className={t.done?'done':''} key={t.id} onClick={()=>onSignal(t.id,{done:!t.done})}>{t.done?<Check size={11}/>:<span/>}{t.text}{t.dueAt&&<em className={`xf-due-chip ${!t.done&&t.dueAt<Date.now()?'overdue':''}`}>DUE {dueLabel(t.dueAt)}</em>}</button>)}</div></div>{tasks.length>6&&<button className="xf-view-all" aria-expanded={tasksExpanded} onClick={()=>setTasksExpanded(v=>!v)}>{tasksExpanded?'SHOW FEWER':`VIEW ALL ${tasks.length} LOOPS`}</button>}</div>}
    <div className="blackbox-relations"><small>RELATED DAMAGE</small><div className="relation-search"><Search size={11}/><input value={relationQuery} onChange={e=>setRelationQuery(e.target.value)} placeholder="SEARCH INCIDENTS TO RELATE..." aria-label="Search incidents to relate"/></div><div className={`xf-expand ${relationsExpanded||relationQuery?'is-open':''}`}><div className="xf-expand-inner xf-relation-buttons">{visibleRelations.map(i=><button className={chosen.relatedIncidentIds.includes(i.id)?'active':''} key={i.id} aria-pressed={chosen.relatedIncidentIds.includes(i.id)} onClick={()=>onToggleRelation(chosen.id,i.id)}><ArrowRightLeft size={10}/>{i.name}</button>)}{visibleRelations.length===0&&<span className="relation-none">NO MATCHES — EVERY INCIDENT IS SEARCHABLE HERE.</span>}</div></div>{relatable.length>12&&!relationQuery&&<button className="xf-view-all" aria-expanded={relationsExpanded} onClick={()=>setRelationsExpanded(v=>!v)}>{relationsExpanded?'SHOW FEWER':`VIEW ALL ${relatable.length} INCIDENTS`}</button>}</div>
    {activity.length>0&&<div className="blackbox-tape">{activity.map(a=><span key={a.id}>{relative(a.createdAt)} AGO // {a.label}{a.editCount&&a.editCount>1?` ×${a.editCount}`:''}</span>)}</div>}
    <IncidentContextPanel ws={ws} incident={chosen} onNavigate={onNavigate} onAttach={onAttach} onDetach={onDetach}/></SpatialSurface>;
}

function SignalMini({ws,onOpenSignal}:{ws:WorkspaceState;onOpenSignal:()=>void}) {
  const [expanded,setExpanded]=useState(false);
  const signals=liveSignals(ws);
  const visible=expanded?signals:signals.slice(0,8);
  return <SpatialSurface className="xf-feed" group="deck-lower"><div className="panel-title"><Radio size={15}/> SIGNAL LEAK <span>{signals.length} CAPTURES</span></div><div className="feed-list"><div className={`xf-expand ${expanded?'is-open':''}`}><div className="xf-expand-inner">{visible.map(c=><div className={`feed-item ${c.type}`} key={c.id}><i/><div><small>{c.type.toUpperCase()} {c.demoSeed && <DemoTag/>} // {relative(c.createdAt)} AGO</small><p>{c.text}</p></div></div>)}</div></div>{signals.length===0&&<Empty label="NO LEAK" detail="Hotwire is waiting."/>}{signals.length>8&&<button className="xf-view-all" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'SHOW FEWER':`VIEW ALL ${signals.length} CAPTURES`}</button>}<button className="xf-view-all" onClick={onOpenSignal}>OPEN SIGNAL ROOM</button></div></SpatialSurface>;
}

function AssetCard({asset,incidentName,onPatch,onDelete,onStudio,spatial,onBundle,demoWorkspace=false,onOpenSample}:{asset:Asset;incidentName?:string;onPatch:(changes:Partial<Asset>)=>void;onDelete:()=>void;onStudio:()=>void;spatial:boolean;onBundle:(otherId:string)=>void;demoWorkspace?:boolean;onOpenSample?:()=>void}){
  const I=assetIcon(asset.kind);const [blobUrl,setBlobUrl]=useState<string>();
  const [blobState,setBlobState]=useState<'none'|'loading'|'present'|'missing'|'error'>(asset.blobKey?'loading':'none');
  const relinkRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{let current:string|undefined; if(!asset.blobKey){setBlobState('none');return;} setBlobState('loading'); void getAssetBlob(asset.blobKey).then(blob=>{if(!blob){setBlobState('missing');return;}current=URL.createObjectURL(blob);setBlobUrl(current);setBlobState('present');}).catch(()=>setBlobState('error'));return()=>{if(current)URL.revokeObjectURL(current)}},[asset.blobKey]);
  const href=asset.source==='file'?blobUrl:asset.source==='studio'?undefined:safeUrl(asset.uri);
  function open(){if(asset.source==='studio'){onStudio();return;}if(href)window.open(href,'_blank','noopener,noreferrer');}
  function save(){if(!blobUrl)return;const a=document.createElement('a');a.href=blobUrl;a.download=asset.name;a.click();}
  async function relink(file?:File){ if(!file||!asset.blobKey)return; try{ await putAssetBlob(asset.blobKey,file); onPatch({size:file.size,mime:file.type||asset.mime}); const url=URL.createObjectURL(file); setBlobUrl(prev=>{if(prev)URL.revokeObjectURL(prev);return url;}); setBlobState('present'); }catch{ setBlobState('error'); } finally{ if(relinkRef.current)relinkRef.current.value=''; } }
  const fileMissing = asset.blobKey!==undefined && (blobState==='missing'||blobState==='error');
  const seeded = demoWorkspace && asset.demoSeed;
  const sampleAsset = asset.tags.includes('sample-project');
  return <SpatialSurface as="article" group="vault-assets" spatialId={asset.id} spatialDraggable={spatial} onSpatialJoin={onBundle} className={`asset-card source-${asset.source}`}><div className="asset-preview">{asset.kind==='image'&&blobUrl?<img src={blobUrl} alt={asset.name}/>:asset.kind==='audio'&&blobUrl?<audio controls src={blobUrl} aria-label={asset.name}/>:asset.kind==='video'&&blobUrl?<video controls src={blobUrl} aria-label={asset.name}/>:<I/>}</div><small>{asset.kind.toUpperCase()} · {asset.source.toUpperCase()} {asset.demoSeed && <DemoTag/>}</small><h3>{asset.name}</h3><p>{incidentName??'UNASSIGNED'}{asset.size?` · ${(asset.size/1024/1024).toFixed(asset.size>1024*1024?1:2)} MB`:''}</p>{fileMissing&&<div className="asset-missing" role="alert"><b>FILE MISSING</b><span>{blobState==='error'?'The stored file could not be read on this device.':'This asset was restored without its file (older backup or another device).'} Re-link the original file or remove the asset.</span><input ref={relinkRef} type="file" hidden onChange={e=>void relink(e.target.files?.[0])}/><button onClick={()=>relinkRef.current?.click()}>RE-LINK FILE</button><button onClick={onDelete}>REMOVE</button></div>}<div className="asset-actions"><button title="Favorite" onClick={()=>onPatch({favorite:!asset.favorite})}><Star size={13} fill={asset.favorite?'currentColor':'none'}/></button>{sampleAsset&&onOpenSample&&<button title="Open sample project" onClick={onOpenSample}><Play size={13}/></button>}{(href||asset.source==='studio')&&<button title="Open" onClick={open}><ExternalLink size={13}/></button>}{blobUrl&&<button title="Download" onClick={save}><Download size={13}/></button>}<button disabled={seeded} title={seeded?'Seeded demo content is reset-only':asset.archived?'Restore':'Archive'} onClick={()=>onPatch({archived:!asset.archived})}><Archive size={13}/></button><button disabled={seeded} title={seeded?'Seeded demo content is reset-only':'Delete'} onClick={onDelete}><Trash2 size={13}/></button></div></SpatialSurface>;
}

function Empty({label,detail}:{label:string;detail:string}) { return <div className="xf-empty"><img className="xf-brand-art xf-brand-art-small" src="/xfactor-mask.jpeg" alt=""/><Sparkles size={22}/><b>{label}</b><p>{detail}</p></div>; }


function AccountPanel({onClose}:{onClose:()=>void}){
  const user=useAuthStore(s=>s.user);const status=useAuthStore(s=>s.status);const signIn=useAuthStore(s=>s.signInWithPassword);const signUp=useAuthStore(s=>s.signUpWithPassword);const magic=useAuthStore(s=>s.sendMagicLink);const signOut=useAuthStore(s=>s.signOut);
  const [mode,setMode]=useState<'signin'|'signup'|'magic'>('signin');const[email,setEmail]=useState('');const[password,setPassword]=useState('');const[message,setMessage]=useState('');const[busy,setBusy]=useState(false);
  async function submit(){const validationError=validateAccountInput(mode,email,password);if(validationError)return setMessage(validationError);setBusy(true);setMessage('');try{if(mode==='magic'){const r=await magic(email.trim());setMessage(r.error??'MAGIC LINK SENT.');}else if(mode==='signin'){const r=await signIn(email.trim(),password);setMessage(r.error??'SIGNED IN.');}else{const r=await signUp(email.trim(),password);setMessage(r.error??(r.needsConfirmation?'CHECK YOUR EMAIL TO CONFIRM.':'ACCOUNT CREATED.'));}}finally{setBusy(false)}}
  return <Dialog label="Account and cloud sync" onBackdropMouseDown={onClose} className="xf-account-panel" backdropClassName="xf-palette-backdrop account-backdrop" initialFocusSelector="input[type='email']"><button className="account-close" aria-label="Close account panel" onClick={onClose}><X size={14}/></button><span>ACCOUNT // CLOUD MIRROR</span><h2>{supabaseConfigured?'LOCAL-FIRST. CLOUD WHEN YOU WANT IT.':'THIS BUILD IS LOCAL-ONLY.'}</h2><p>Your browser/device remains authoritative. Signing in mirrors workspace metadata to the configured xFactor.OS Supabase project; Vault file blobs remain local to this device.</p>{!supabaseConfigured?<div className="account-offline">No cloud endpoint is configured for this deployment. Nothing is broken and no data leaves this device.</div>:user?<div className="account-user"><b>{user.email}</b><small>{status.toUpperCase()} · WORKSPACE METADATA SYNC ENABLED</small><button onClick={()=>void signOut()}>SIGN OUT</button></div>:<><div className="account-tabs"><button className={mode==='signin'?'active':''} onClick={()=>setMode('signin')}>SIGN IN</button><button className={mode==='signup'?'active':''} onClick={()=>setMode('signup')}>CREATE</button><button className={mode==='magic'?'active':''} onClick={()=>setMode('magic')}>MAGIC LINK</button></div><input type="email" value={email} aria-invalid={message&&validateAccountInput(mode,email,password)?true:undefined} onChange={e=>{setEmail(e.target.value);setMessage('');}} placeholder="EMAIL"/>{mode!=='magic'&&<input type="password" value={password} aria-invalid={message&&validateAccountInput(mode,email,password)?true:undefined} onChange={e=>{setPassword(e.target.value);setMessage('');}} onKeyDown={e=>{if(e.key==='Enter')void submit()}} placeholder="PASSWORD"/>}<button className="account-submit" disabled={busy} onClick={()=>void submit()}>{busy?'WORKING...':mode==='signin'?'SIGN IN':mode==='signup'?'CREATE ACCOUNT':'SEND LINK'}</button>{message&&<div className="account-message" role="alert">{message}</div>}</>}</Dialog>;
}

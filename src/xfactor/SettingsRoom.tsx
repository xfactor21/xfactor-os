import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Command, Gauge, HardDrive, History, MonitorCog, Palette, RotateCcw, Settings2, Sparkles, Trash2, Type } from 'lucide-react';
import { MotionSlider } from './motion';
import type { WorkspaceState } from './domain';
import { ACCENT_PRESETS, MIN_AA_CONTRAST, worstCaseContrast, type AccentPreset } from './theme';
import {
  MAX_RESTORE_POINTS, MAX_RESTORE_POINT_BYTES, createRestorePoint, deleteRestorePoint,
  listRestorePoints, rollbackToRestorePoint, type RestorePointMeta,
} from './restorePoints';
import { liveAssets } from './trash';
import { buildInfo } from './buildInfo';

/** Settings accordion card (Accordion primitive: 180° chevron, 320ms). */
function SettingCard({ icon, title, detail, wide, children }: { icon: ReactNode; title: string; detail: string; wide?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`m6-setting-card ${wide ? 'wide' : ''} xf-accordion ${open ? 'is-open' : ''}`}>
      <button className="m6-setting-title xf-accordion-head" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {icon}<div><b>{title}</b><span>{detail}</span></div>
        <ChevronDown size={15} className="xf-accordion-chevron" aria-hidden="true" />
      </button>
      <div className="xf-accordion-body"><div className="xf-accordion-inner">{children}</div></div>
    </section>
  );
}
import { DEFAULT_M6_SETTINGS, loadM6Settings, saveM6Settings, type M6Settings } from './m6Settings';
import { countAssetBlobs, storageEstimate } from './assetStore';
import { storageFailureMessage } from './safeStorage';
import { TRASH_RETENTION_DAYS, WORKSPACE_STORAGE_KEY, loadWorkspace } from './store';
import { trashedEntities } from './trash';

export interface SettingsRoomProps {
  workspace?: WorkspaceState;
  appVersion?: string;
  onRestoreWorkspace?: (workspace: WorkspaceState) => void;
  onNotice?: (label: string) => void;
  onSuccess?: (label: string) => void;
}

export default function SettingsRoom(props: SettingsRoomProps) {
  const { workspace, appVersion = buildInfo().version, onRestoreWorkspace, onNotice, onSuccess } = props;
  const [settings, setSettings] = useState<M6Settings>(loadM6Settings);
  const [saveError, setSaveError] = useState<string>();
  const [storageInfo, setStorageInfo] = useState<{ usageMb?: string; quotaMb?: string; vaultFiles?: number; workspaceKb?: string }>({});
  const [restorePoints, setRestorePoints] = useState<RestorePointMeta[]>([]);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [rollbackConfirm, setRollbackConfirm] = useState<string | null>(null);
  const currentWorkspace = workspace ?? loadWorkspace();
  const [trashCount] = useState(() => {
    try { return trashedEntities(loadWorkspace()).length; } catch { return 0; }
  });

  const refreshRestorePoints = async () => {
    try { setRestorePoints(await listRestorePoints()); } catch { setRestorePoints([]); }
  };
  useEffect(() => { void refreshRestorePoints(); }, []);

  async function handleCreateRestorePoint() {
    setRestoreBusy(true);
    try {
      const meta = await createRestorePoint(currentWorkspace, 'manual', appVersion);
      await refreshRestorePoints();
      onSuccess?.(`RESTORE POINT CREATED — ${meta.counts.incidents} INCIDENTS, ${meta.blobCount} FILES`);
    } catch {
      onNotice?.('RESTORE POINT FAILED — STORAGE UNAVAILABLE');
    } finally {
      setRestoreBusy(false);
    }
  }

  async function handleRollback(key: string) {
    setRestoreBusy(true);
    try {
      const result = await rollbackToRestorePoint(key, currentWorkspace, appVersion);
      onRestoreWorkspace?.(result.workspace);
      await refreshRestorePoints();
      setRollbackConfirm(null);
      onSuccess?.('ROLLED BACK — PRE-ROLLBACK SNAPSHOT SAVED');
    } catch {
      onNotice?.('ROLLBACK FAILED — WORKSPACE UNCHANGED');
    } finally {
      setRestoreBusy(false);
    }
  }

  const wallpaperCandidates = liveAssets(currentWorkspace).filter(a => a.kind === 'image' && a.blobKey);
  const restorePointBytes = restorePoints.reduce((sum, p) => sum + p.bytes, 0);

  useEffect(() => {
    const result = saveM6Settings(settings);
    setSaveError(result.ok ? undefined : storageFailureMessage(result.reason));
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [estimate, vaultFiles] = await Promise.all([
        storageEstimate(),
        countAssetBlobs().catch(() => undefined),
      ]);
      if (cancelled) return;
      let workspaceKb: string | undefined;
      try {
        const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
        if (raw) workspaceKb = `${Math.max(1, Math.round(raw.length / 1024))} KB`;
      } catch { /* readout only */ }
      setStorageInfo({
        usageMb: estimate ? (estimate.usage / 1024 / 1024).toFixed(1) : undefined,
        quotaMb: estimate ? (estimate.quota / 1024 / 1024).toFixed(0) : undefined,
        vaultFiles,
        workspaceKb,
      });
    })();
    return () => { cancelled = true; };
  }, []);

  const patch = <K extends keyof M6Settings>(key: K, value: M6Settings[K]) =>
    setSettings(current => ({ ...current, [key]: value }));

  return <section className="xf-page m6-settings-room">
    <div className="xf-section-head">
      <div><span className="kicker">SYSTEM SETTINGS //</span><h1>TUNE THE CHAOS.</h1><p>Device-local behavior, readability, spatial intensity, browser capture limits, and Workbench defaults.</p></div>
      <button className="xf-big-action" onClick={() => setSettings({ ...DEFAULT_M6_SETTINGS })}><RotateCcw size={16}/> RESET DEFAULTS</button>
    </div>

    <div className="m6-settings-grid">
      <SettingCard icon={<Type/>} title="READABILITY" detail="Stop making users squint.">
        <label>UI SCALE <strong>{Math.round(settings.uiScale * 100)}%</strong><MotionSlider ariaLabel="UI scale" value={settings.uiScale} min={0.95} max={1.45} step={0.05} format={v => `${Math.round(v * 100)}%`} onChange={v => patch('uiScale', v)}/></label>
        <label>ICON SCALE <strong>{Math.round(settings.iconScale * 100)}%</strong><MotionSlider ariaLabel="Icon scale" value={settings.iconScale} min={0.9} max={1.5} step={0.05} format={v => `${Math.round(v * 100)}%`} onChange={v => patch('iconScale', v)}/></label>
      </SettingCard>

      <SettingCard icon={<Sparkles/>} title="SPATIAL ENGINE" detail="How hard Plasma/Matter hits the GPU.">
        <div className="m6-seg">{(['full','balanced','reduced'] as const).map(v => <button className={settings.spatialFx===v?'active':''} key={v} onClick={() => patch('spatialFx', v)}>{v.toUpperCase()}</button>)}</div>
        <label className="m6-toggle"><input type="checkbox" checked={settings.reduceMotion} onChange={e => patch('reduceMotion', e.target.checked)}/><span>REDUCE MOTION</span></label>
      </SettingCard>

      <SettingCard icon={<Command/>} title="COMMAND DECK" detail="Fast access should always be obvious.">
        <label className="m6-toggle"><input type="checkbox" checked={settings.commandFab} onChange={e => patch('commandFab', e.target.checked)}/><span>SHOW COMMAND FAB</span></label>
        <label className="m6-toggle"><input type="checkbox" checked={settings.confirmDeletes} onChange={e => patch('confirmDeletes', e.target.checked)}/><span>CONFIRM DESTRUCTIVE ACTIONS</span></label>
        <p>When on, deletes and backup restores ask first. Either way, deletes move items to Trash with an 8-second undo, and Tape entries can restore them.</p>
      </SettingCard>

      <SettingCard icon={<Trash2/>} title="TRASH RETENTION" detail="Deletes are reversible — for a while.">
        <p>Deleted incidents, piles, signals, Vault assets, and layouts stay in Trash for <strong>{TRASH_RETENTION_DAYS} days</strong>, then are permanently removed (Vault files included). Restore from the undo toast or from the item's Tape entry. Currently in Trash: <strong>{trashCount}</strong> item{trashCount === 1 ? '' : 's'}.</p>
      </SettingCard>

      <SettingCard icon={<Palette/>} title="THEME" detail="Accent, wallpaper, density. Brand artwork never recolors." wide>
        <div className="m6-seg" role="group" aria-label="Accent preset">
          {(Object.keys(ACCENT_PRESETS) as Array<Exclude<AccentPreset, 'custom'>>).map(preset => (
            <button key={preset} className={settings.accent === preset ? 'active' : ''} onClick={() => patch('accent', preset)}>
              <span className="xf-accent-swatch" style={{ background: ACCENT_PRESETS[preset].accent }} aria-hidden="true"/> {preset.toUpperCase()}
            </button>
          ))}
          <button className={settings.accent === 'custom' ? 'active' : ''} onClick={() => patch('accent', 'custom')}>CUSTOM</button>
        </div>
        {settings.accent === 'custom' && (
          <label>CUSTOM ACCENT <input type="color" aria-label="Custom accent color" value={settings.customAccent} onChange={e => patch('customAccent', e.target.value)}/></label>
        )}
        <div className="m6-seg" role="group" aria-label="Card density">
          <button className={settings.density === 'comfortable' ? 'active' : ''} onClick={() => patch('density', 'comfortable')}>COMFORTABLE</button>
          <button className={settings.density === 'compact' ? 'active' : ''} onClick={() => patch('density', 'compact')}>COMPACT</button>
        </div>
        <label>FLOOR WALLPAPER
          <select aria-label="Floor wallpaper image" value={settings.wallpaperAssetId ?? ''} onChange={e => patch('wallpaperAssetId', e.target.value || undefined)}>
            <option value="">NONE</option>
            {wallpaperCandidates.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
          </select>
        </label>
        {wallpaperCandidates.length === 0 && <p>Vault an image file to use it as Floor wallpaper.</p>}
        {settings.wallpaperAssetId && <>
          <label>DIM <strong>{Math.round(settings.wallpaperDim * 100)}%</strong><MotionSlider ariaLabel="Wallpaper dim" value={settings.wallpaperDim} min={0} max={0.95} step={0.01} format={v => `${Math.round(v * 100)}%`} onChange={v => patch('wallpaperDim', v)}/></label>
          <label>BLUR <strong>{settings.wallpaperBlur}px</strong><MotionSlider ariaLabel="Wallpaper blur" value={settings.wallpaperBlur} min={0} max={24} step={1} format={v => `${Math.round(v)}px`} onChange={v => patch('wallpaperBlur', Math.round(v))}/></label>
          <p>Text contrast over this wallpaper is at least <strong>{worstCaseContrast(settings.wallpaperDim).toFixed(1)}:1</strong> even against a pure-white image{worstCaseContrast(settings.wallpaperDim) >= MIN_AA_CONTRAST ? ' — meets AA (4.5:1).' : ' — below AA 4.5:1; raise DIM to restore it.'}</p>
        </>}
      </SettingCard>

      <SettingCard icon={<History/>} title="RESTORE POINTS" detail="Snapshots before imports, conflicts, and each new day." wide>
        <p>Up to {MAX_RESTORE_POINTS} points, {(MAX_RESTORE_POINT_BYTES / 1024 / 1024).toFixed(0)} MB total — currently <strong>{restorePoints.length}</strong> point{restorePoints.length === 1 ? '' : 's'} using <strong>{(restorePointBytes / 1024 / 1024).toFixed(1)} MB</strong>. Rolling back snapshots the current state first, so a rollback is itself reversible.</p>
        <button className="xf-big-action" disabled={restoreBusy} onClick={() => void handleCreateRestorePoint()}>CREATE RESTORE POINT</button>
        {restorePoints.length === 0 ? <p>No restore points yet. One is created automatically before imports and on the first load of each day.</p> : (
          <div className="xf-restore-list">
            {restorePoints.map(point => (
              <div className="xf-restore-row" key={point.key}>
                <div>
                  <b>{new Date(point.createdAt).toLocaleString()}</b>
                  <span>{point.reason.toUpperCase()} · {point.full ? `FULL (${point.blobCount} FILES)` : 'METADATA ONLY'} · {point.counts.incidents} INCIDENTS · {point.counts.assets} ASSETS · {point.counts.signals} SIGNALS · {(point.bytes / 1024 / 1024).toFixed(1)} MB</span>
                </div>
                {rollbackConfirm === point.key ? (
                  <span><button disabled={restoreBusy} onClick={() => void handleRollback(point.key)}>ROLL BACK NOW</button> <button onClick={() => setRollbackConfirm(null)}>CANCEL</button></span>
                ) : (
                  <span><button disabled={restoreBusy} onClick={() => setRollbackConfirm(point.key)}>ROLL BACK</button> <button disabled={restoreBusy} aria-label="Delete restore point" onClick={() => void deleteRestorePoint(point.key).then(refreshRestorePoints)}><Trash2 size={12}/></button></span>
                )}
              </div>
            ))}
          </div>
        )}
      </SettingCard>

      <SettingCard icon={<Gauge/>} title="BROWSER CAPTURE" detail="Bounded on purpose. No runaway crawlers.">
        <label>SUBPAGE DEPTH <strong>{settings.browserCaptureDepth}</strong><MotionSlider ariaLabel="Browser capture subpage depth" value={settings.browserCaptureDepth} min={0} max={2} step={1} format={v => `${Math.round(v)}`} onChange={v => patch('browserCaptureDepth', Math.round(v))}/></label>
        <label>PAGE CAP <strong>{settings.browserMaxPages}</strong><MotionSlider ariaLabel="Browser capture page cap" value={settings.browserMaxPages} min={4} max={24} step={2} format={v => `${Math.round(v)}`} onChange={v => patch('browserMaxPages', Math.round(v))}/></label>
      </SettingCard>

      <SettingCard icon={<MonitorCog/>} title="WORKBENCH DEFAULT VIEW" detail="The cockpit remains resizable; this chooses the opening emphasis." wide>
        <div className="m6-seg">{([
          ['cockpit','COCKPIT'],
          ['code-focus','CODE FOCUS'],
          ['preview-focus','PREVIEW FOCUS'],
        ] as const).map(([value,label]) => <button className={settings.workbenchView===value?'active':''} key={value} onClick={() => patch('workbenchView', value)}>{label}</button>)}</div>
      </SettingCard>

      <SettingCard icon={<HardDrive/>} title="STORAGE" detail="What this device is holding, measured — not guessed." wide>
        {saveError && <p role="alert">{saveError}</p>}
        <p>
          {storageInfo.usageMb !== undefined
            ? <>Browser storage in use: <strong>{storageInfo.usageMb} MB</strong> of <strong>{storageInfo.quotaMb} MB</strong> available. </>
            : <>Browser storage estimate is not available in this context. </>}
          {storageInfo.vaultFiles !== undefined && <>Vault files stored locally: <strong>{storageInfo.vaultFiles}</strong>. </>}
          {storageInfo.workspaceKb && <>Workspace metadata: <strong>{storageInfo.workspaceKb}</strong>.</>}
        </p>
        <p>Backups from the Tape room include Vault files. If storage fills up, export a backup, then remove Vault files you no longer need.</p>
      </SettingCard>

      <SettingCard icon={<Sparkles/>} title="ABOUT" detail="The exact build you are running." wide>
        <dl className="xf-about-grid">
          <div><dt>VERSION</dt><dd>v{buildInfo().version}</dd></div>
          <div><dt>BUILD</dt><dd>Build {buildInfo().build}</dd></div>
          <div><dt>COMMIT</dt><dd>{buildInfo().commit}</dd></div>
          <div><dt>BUILD DATE</dt><dd>{buildInfo().date}</dd></div>
          <div><dt>RUNTIME</dt><dd>{buildInfo().runtime === 'desktop' ? 'Desktop app' : 'Web'}</dd></div>
        </dl>
        <p>Report problems with the version and Build above — they identify this exact release.</p>
      </SettingCard>

      <section className="m6-setting-card wide m6-settings-note">
        <Settings2/><div><b>LOCAL-FIRST SETTINGS</b><p>These preferences stay on this device. Project content and workspace data keep their existing sync rules.</p></div>
      </section>
    </div>
  </section>;
}

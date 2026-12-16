import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, Command, Gauge, HardDrive, MonitorCog, RotateCcw, Settings2, Sparkles, Trash2, Type } from 'lucide-react';
import { MotionSlider } from './motion';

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

export default function SettingsRoom() {
  const [settings, setSettings] = useState<M6Settings>(loadM6Settings);
  const [saveError, setSaveError] = useState<string>();
  const [storageInfo, setStorageInfo] = useState<{ usageMb?: string; quotaMb?: string; vaultFiles?: number; workspaceKb?: string }>({});
  const [trashCount] = useState(() => {
    try { return trashedEntities(loadWorkspace()).length; } catch { return 0; }
  });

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

      <section className="m6-setting-card wide m6-settings-note">
        <Settings2/><div><b>LOCAL-FIRST SETTINGS</b><p>These preferences stay on this device. Project content and workspace data keep their existing sync rules.</p></div>
      </section>
    </div>
  </section>;
}

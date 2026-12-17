import { useMemo, useState } from 'react';
import { Download, FileCode2, FileText, Folder, FolderOpen, Image, MonitorDown, Music, RefreshCw, Search, Video } from 'lucide-react';
import { isTauri } from '../lib/platform';
import { safeSetItem } from './safeStorage';
import { fabrixCapabilityForPath, fabrixLaunchHub, fabrixPublishArtifact } from './fabrixClient';
import { chooseProjectFolder, flattenProjectFiles, isLikelyTextProjectFile, readProjectTextFile, scanProjectFolder, type ProjectEntry, type ProjectScanResult } from '../lib/projectFolder';

type Preview = { path: string; content: string };

const RECENT_KEY = 'xfactor-m6-file-roots-v1';

function recentRoots(): string[] {
  try { const value = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(value) ? value.filter(v => typeof v === 'string').slice(0,8) : []; }
  catch { return []; }
}

function saveRecent(path: string) {
  const next = [path, ...recentRoots().filter(item => item !== path)].slice(0,8);
  safeSetItem(RECENT_KEY, JSON.stringify(next));
}

function kind(path: string) {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  if (['png','jpg','jpeg','gif','webp','svg'].includes(ext)) return 'IMAGE';
  if (['mp3','wav','ogg','m4a'].includes(ext)) return 'AUDIO';
  if (['mp4','webm','mov'].includes(ext)) return 'VIDEO';
  if (['js','jsx','ts','tsx','css','html','py','rs','json','toml','md'].includes(ext)) return 'CODE';
  return 'FILE';
}

function iconFor(path: string) {
  const k = kind(path);
  return k === 'IMAGE' ? Image : k === 'AUDIO' ? Music : k === 'VIDEO' ? Video : k === 'CODE' ? FileCode2 : FileText;
}

export default function FileExplorerRoom() {
  const desktop = isTauri();
  const [root, setRoot] = useState('');
  const [scan, setScan] = useState<ProjectScanResult>();
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recents, setRecents] = useState(recentRoots);
  const [fabrixStatus,setFabrixStatus]=useState('');

  const files = useMemo(() => scan ? flattenProjectFiles(scan.entries).filter(entry => entry.kind === 'file') : [], [scan]);
  const filtered = useMemo(() => files.filter(file => !query || file.relativePath.toLowerCase().includes(query.toLowerCase())), [files, query]);

  async function load(path: string) {
    setBusy(true); setError('');
    try {
      const next = await scanProjectFolder(path);
      setRoot(path); setScan(next); setPreview(undefined); saveRecent(path); setRecents(recentRoots());
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  async function choose() {
    if (!isTauri()) { setError('THE EXPERIMENTAL FILE EXPLORER USES THE DESKTOP APP APPROVED FOLDER SCOPE.'); return; }
    try { const path = await chooseProjectFolder(); if (path) await load(path); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }

  // Web capability card (M14): the web build cannot read local folders,
  // so it says what the desktop build unlocks and where to get it
  // instead of presenting an error-first dead end. No destructive or
  // file affordances render here; the honest Tauri-scope error above
  // remains for real desktop failures.
  if (!desktop) {
    return <section className="xf-page m6-files-room">
      <div className="xf-section-head"><div><span className="kicker">FILES // DESKTOP</span><h1>SHATTER EXPLORER LIVES ON THE DESKTOP.</h1><p>The web build cannot read your local folders — browsers do not grant that access. The Windows desktop build of xFactor.OS unlocks the full Shatter Explorer.</p></div></div>
      <div className="m6-files-capability">
        <img className="xf-brand-art" src="/xfactor-mask.jpeg" alt="xFactor mask — pink-and-black hooded figure with X eyes and a stitched mouth"/>
        <div className="m6-setting-title"><MonitorDown/><div><b>WHAT THE DESKTOP BUILD UNLOCKS</b><span>Native, local-only, and scoped to folders you approve.</span></div></div>
        <ul>
          <li><b>Approved-folder project maps</b> — pick one local root and explore it as fragments, never the whole disk.</li>
          <li><b>Fragment inspector</b> — peek inside text and code files without leaving the map.</li>
          <li><b>fabriX publishing</b> — send a fragment or project artifact to the fabriX Suite from the inspector.</li>
          <li><b>Desktop shell</b> — tray presence, quick capture, and the native Browser webview for sites that block web embeds.</li>
        </ul>
        <p>Your Floor, Vault, Signal, and Workbench work fully here on the web. Files you import into the Vault stay available in this browser.</p>
        <a className="xf-big-action" href="https://planet-x.co" target="_blank" rel="noopener noreferrer"><Download size={15}/> GET THE WINDOWS DESKTOP BUILD VIA PLANET X</a>
        <small>The Windows build is distributed through Planet X — planet-x.co carries the current desktop release.</small>
      </div>
    </section>;
  }

  async function open(entry: ProjectEntry) {
    if (!root || entry.kind !== 'file') return;
    if (!isLikelyTextProjectFile(entry.relativePath)) {
      setPreview({ path: entry.relativePath, content: 'BINARY / NON-TEXT FRAGMENT\n\nOpen this file through its associated tool or Workbench project.' });
      return;
    }
    try {
      const body = await readProjectTextFile(root, entry.relativePath);
      setPreview({ path: entry.relativePath, content: body.slice(0, 120000) });
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }

  async function sendPreviewToFabrix(){if(!preview||!root)return;setFabrixStatus('SENDING...');try{const capability=fabrixCapabilityForPath(preview.path);const result=await fabrixPublishArtifact({schema_version:'1.0',artifact_id:`xfactor-file:${preview.path}`,source_product_id:'planetx.xfactor-os',capability,name:preview.path.split('/').pop(),project:{root_name:root.split(/[\\/]/).pop()},file:{relative_path:preview.path,kind:kind(preview.path)},created_at:new Date().toISOString()});setFabrixStatus(result.ok?(result.mode==='rpc'?'PUBLISHED TO FABRIX':'STAGED IN FABRIX HOME'):(result.message??'DESKTOP BRIDGE REQUIRED'))}catch(err){setFabrixStatus(err instanceof Error?err.message:String(err))}}

  return <section className="xf-page m6-files-room">
    <div className="xf-section-head"><div><span className="kicker">FILES //</span><h1>SHATTER EXPLORER.</h1><p>A local-only project map: pick one approved root, then move through fragments instead of pretending the whole disk belongs to the app.</p></div>
      <div className="xf-floor-actions"><button onClick={choose}><FolderOpen size={16}/> OPEN ROOT</button>{root&&<button onClick={() => void load(root)}><RefreshCw size={16}/> RESCAN</button>}</div>
    </div>

    <div className="m6-file-status"><b>{root || 'NO LOCAL ROOT CONNECTED'}</b><span>{scan ? `${scan.fileCount} FILES · ${scan.directoryCount} DIRECTORIES${scan.truncated ? ' · SAFETY-TRUNCATED' : ''}` : isTauri() ? 'CHOOSE A ROOT TO BEGIN' : 'DESKTOP APP REQUIRED FOR LOCAL FILE ACCESS'}</span></div>
    {error && <div className="dev-binding-error">{error}</div>}

    <div className="m6-file-grid">
      <aside className="m6-file-roots">
        <div className="m6-pane-label"><Folder size={14}/> ROOT STACK</div>
        <button className="m6-root-open" onClick={choose}><FolderOpen size={18}/><span>OPEN SOMETHING REAL</span></button>
        {recents.map(path => <button key={path} className={path===root?'active':''} onClick={() => void load(path)}><small>RECENT</small><span>{path.split(/[\\/]/).pop()}</span><i>{path}</i></button>)}
      </aside>

      <section className="m6-fragment-map">
        <div className="m6-file-search"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="FILTER FRAGMENTS..."/><span>{filtered.length}</span></div>
        {busy ? <div className="m6-file-empty">READING THE DAMAGE...</div> : !scan ? <div className="m6-file-empty">PICK A FOLDER. THIS VIEW WILL TURN IT INTO A PROJECT MAP.</div> :
          <div className="m6-fragment-grid">{filtered.slice(0,1200).map(file => { const I = iconFor(file.relativePath); return <button key={file.relativePath} className={`m6-fragment kind-${kind(file.relativePath).toLowerCase()} ${preview?.path===file.relativePath?'active':''}`} onClick={() => void open(file)}><I size={17}/><span>{file.name}</span><small>{file.relativePath}</small></button>; })}</div>}
      </section>

      <aside className="m6-file-inspector">
        <div className="m6-pane-label"><FileCode2 size={14}/> FRAGMENT INSPECTOR</div>
        {preview ? <><b>{preview.path.split('/').pop()}</b><small>{preview.path}</small><div className="m8-fabrix-inline-actions"><button onClick={()=>void sendPreviewToFabrix()}>SEND TO FABRIX</button><button onClick={()=>void fabrixLaunchHub('fabrix://artifact?source=planetx.xfactor-os')}>USE IN…</button>{fabrixStatus&&<span>{fabrixStatus}</span>}</div><pre>{preview.content}</pre></> : <div className="m6-file-empty">SELECT A FILE TO PEEK INSIDE WITHOUT LEAVING THE MAP.</div>}
      </aside>
    </div>
  </section>;
}

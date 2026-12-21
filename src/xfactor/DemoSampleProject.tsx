import { useMemo, useState } from 'react';
import { ArrowLeft, FileCode2, Play, RotateCcw, Square } from 'lucide-react';
import { DEMO_COPY } from './demo';
import { DemoCtaButtons } from './DemoChrome';
import { DEMO_SAMPLE_FILES, buildDemoSamplePreviewHtml, demoSampleFile } from './demoSample';

/**
 * Signal Garden sample project: file click-through plus an honest
 * in-browser preview. The iframe is sandboxed with scripts only (no
 * same-origin access) and runs only this sample's own files.
 */
export default function DemoSampleProject({ onBack }: { onBack: () => void }) {
  const [selectedPath, setSelectedPath] = useState('src/garden.js');
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const selected = demoSampleFile(selectedPath);
  const previewHtml = useMemo(() => buildDemoSamplePreviewHtml(), []);
  const lines = selected.content.split('\n');

  function runPreview() {
    setRunning(true);
    setRunKey(key => key + 1);
  }

  return (
    <section className="xf-page xf-demo-sample" aria-label="Signal Garden sample project">
      <div className="xf-section-head">
        <div>
          <span className="kicker">SAMPLE PROJECT // DEMO</span>
          <h1>SIGNAL GARDEN.</h1>
          <p>A genuine self-contained sample: read the files, then run the preview. {DEMO_COPY.sampleHonesty}</p>
        </div>
        <div className="xf-floor-actions">
          <button type="button" onClick={onBack}><ArrowLeft size={14}/> BACK TO THE FLOOR</button>
          {running ? (
            <>
              <button type="button" onClick={runPreview}><RotateCcw size={14}/> RESTART PREVIEW</button>
              <button type="button" className="pink" onClick={() => setRunning(false)}><Square size={14}/> STOP</button>
            </>
          ) : (
            <button type="button" className="pink" onClick={runPreview}><Play size={14}/> RUN PREVIEW</button>
          )}
        </div>
      </div>

      <div className="xf-demo-sample-grid">
        <aside className="xf-demo-sample-files" aria-label="Sample project files">
          <div className="xf-demo-sample-files-head">
            <span>signal-garden/</span>
            <small>DEMO PROJECT FILES</small>
          </div>
          {DEMO_SAMPLE_FILES.map(file => (
            <button
              key={file.path}
              type="button"
              className={file.path === selectedPath ? 'active' : ''}
              aria-pressed={file.path === selectedPath}
              onClick={() => setSelectedPath(file.path)}
            >
              <FileCode2 size={14}/>
              <span>
                <b>{file.path}</b>
                <small>{file.description}</small>
              </span>
              <em>{file.language}</em>
            </button>
          ))}
          <p className="xf-demo-sample-file-note">These are the sample's real files. Editing project files is a desktop Workbench capability; the demo viewer is read-only.</p>
        </aside>

        <div className="xf-demo-sample-viewer">
          <div className="xf-demo-sample-viewer-head">
            <span>{selected.path}</span>
            <small>{selected.language} // {lines.length} LINES // READ-ONLY DEMO VIEW</small>
          </div>
          <pre aria-label={`${selected.path} contents`}><code>{lines.map((line, index) => (
            <span className="xf-demo-code-line" key={`${selected.path}-${index}`}>
              <i>{index + 1}</i>{line || ' '}
            </span>
          ))}</code></pre>
        </div>
      </div>

      <section className="xf-demo-sample-preview" aria-label="Signal Garden running preview">
        <div className="xf-demo-sample-preview-head">
          <div>
            <span>RUN // IN-BROWSER PREVIEW</span>
            <h2>{running ? 'SIGNAL GARDEN IS RUNNING.' : 'READY TO RUN.'}</h2>
            <p>{running ? 'Move across the canvas to plant blooms. Tempo, density, and hue controls are live inside the sample.' : 'Run executes only this sample’s HTML, CSS, and JavaScript in a sandboxed frame. No terminal, build, or machine process is involved.'}</p>
          </div>
          {running ? (
            <button type="button" onClick={() => setRunning(false)}><Square size={14}/> STOP PREVIEW</button>
          ) : (
            <button type="button" className="pink" onClick={runPreview}><Play size={14}/> RUN SIGNAL GARDEN</button>
          )}
        </div>
        {running ? (
          <iframe
            key={runKey}
            title="Signal Garden in-browser preview"
            sandbox="allow-scripts"
            srcDoc={previewHtml}
          />
        ) : (
          <div className="xf-demo-sample-placeholder">
            <Play size={26}/>
            <b>PREVIEW STOPPED</b>
            <span>Press Run to execute the sample in this browser frame.</span>
          </div>
        )}
      </section>

      <div className="xf-demo-sample-desktop">
        <p><b>What the desktop adds:</b> real project folders, an editor, terminal, builds, Git, search, and problems — running your actual code, not a sandboxed sample.</p>
        <DemoCtaButtons compact/>
      </div>
    </section>
  );
}

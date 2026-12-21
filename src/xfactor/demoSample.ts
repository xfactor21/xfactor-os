/**
 * Signal Garden — the seeded sample project for the web demo.
 *
 * The files below are the project. The demo renders them in a file
 * viewer and, on Run, assembles the same HTML/CSS/JS into a sandboxed
 * iframe preview. That preview executes only this self-contained
 * sample in the browser; it is not a terminal, build system, or
 * general code runner. Real project execution is a desktop Workbench
 * capability.
 */

export interface DemoSampleFile {
  path: string;
  language: string;
  description: string;
  content: string;
}

const readme = `# Signal Garden

A tiny interactive signal visualizer built for the xFactor.OS web demo.

## What it does

Signal Garden grows animated signal "flowers" from a shared tempo.
Move the pointer across the canvas to plant blooms, then tune tempo,
density, and hue to change the garden's behavior.

## Files

- \`index.html\` — controls and canvas shell
- \`styles.css\` — the dark studio surface and control styling
- \`src/garden.js\` — deterministic animation engine and pointer blooms
- \`notes/release-checklist.md\` — the sample project's working notes

## Running it

In the xFactor.OS web demo, **Run preview** executes this sample in a
sandboxed browser frame. In the desktop Workbench, a real project
folder would open with its editor, terminal, preview, Git state, and
problems in one place.
`;

const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Signal Garden</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <main class="garden-shell">
      <header>
        <p class="kicker">SIGNAL GARDEN // SAMPLE PROJECT</p>
        <h1>Grow a signal.</h1>
        <p>Move across the canvas to plant blooms. The garden keeps time; you change the weather.</p>
      </header>

      <section class="stage" aria-label="Interactive Signal Garden canvas">
        <canvas id="garden" width="960" height="540"></canvas>
        <div class="readout" aria-live="polite">
          <span id="bloom-count">0 blooms</span>
          <span id="tempo-readout">72 BPM</span>
        </div>
      </section>

      <section class="controls" aria-label="Garden controls">
        <label>
          Tempo
          <input id="tempo" type="range" min="42" max="132" value="72" />
        </label>
        <label>
          Density
          <input id="density" type="range" min="8" max="64" value="28" />
        </label>
        <label>
          Hue drift
          <input id="hue" type="range" min="0" max="180" value="54" />
        </label>
        <button id="pause" type="button">Pause</button>
        <button id="reseed" type="button">Reseed</button>
      </section>
    </main>
    <script src="src/garden.js"></script>
  </body>
</html>
`;

const styles = `:root {
  color-scheme: dark;
  --bg: #07050a;
  --panel: #120a16;
  --line: #3b1d30;
  --hot: #ff2aa3;
  --cyan: #20d9ff;
  --text: #f6f1f4;
  --dim: #b9a8b4;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(circle at 70% 8%, rgba(255, 42, 163, .18), transparent 34%), var(--bg);
  color: var(--text);
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
}

.garden-shell {
  width: min(1040px, calc(100% - 28px));
  margin: 0 auto;
  padding: 26px 0 34px;
}

.kicker {
  margin: 0 0 8px;
  color: var(--cyan);
  font: 800 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: .18em;
}

h1 {
  margin: 0;
  font-size: clamp(34px, 6vw, 64px);
  line-height: .95;
  letter-spacing: -.04em;
}

header p:last-child {
  max-width: 620px;
  color: var(--dim);
  line-height: 1.6;
}

.stage {
  position: relative;
  margin-top: 22px;
  border: 1px solid var(--line);
  background: var(--panel);
  overflow: hidden;
}

canvas {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  cursor: crosshair;
  touch-action: none;
}

.readout {
  position: absolute;
  left: 12px;
  bottom: 12px;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.readout span {
  padding: 6px 8px;
  border: 1px solid rgba(255, 42, 163, .55);
  background: rgba(7, 5, 10, .82);
  color: #ffd7ef;
  font: 700 11px ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: .08em;
}

.controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto auto;
  gap: 12px;
  align-items: end;
  margin-top: 14px;
}

label {
  display: grid;
  gap: 7px;
  color: var(--dim);
  font: 700 11px ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: .12em;
  text-transform: uppercase;
}

input[type="range"] { width: 100%; accent-color: var(--hot); }

button {
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid var(--line);
  background: #1a0d1d;
  color: var(--text);
  font: 800 11px ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: .1em;
  cursor: pointer;
}

button:hover { border-color: var(--hot); }

@media (max-width: 720px) {
  .controls { grid-template-columns: 1fr 1fr; }
  .controls label:first-child { grid-column: 1 / -1; }
}
`;

const gardenJs = `const canvas = document.getElementById('garden');
const ctx = canvas.getContext('2d');
const tempoInput = document.getElementById('tempo');
const densityInput = document.getElementById('density');
const hueInput = document.getElementById('hue');
const pauseButton = document.getElementById('pause');
const reseedButton = document.getElementById('reseed');
const bloomCount = document.getElementById('bloom-count');
const tempoReadout = document.getElementById('tempo-readout');

let seed = 20261221;
let running = true;
let startedAt = performance.now();
let pausedAt = 0;
let blooms = [];

function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

function makeBloom(x, y, strength) {
  return {
    x: x,
    y: y,
    born: performance.now(),
    phase: random() * Math.PI * 2,
    petals: 5 + Math.floor(random() * 5),
    radius: 18 + random() * 46 * strength,
    drift: (random() - 0.5) * 0.8
  };
}

function seedGarden() {
  blooms = [];
  const density = Number(densityInput.value);
  for (let i = 0; i < density; i += 1) {
    blooms.push(makeBloom(60 + random() * 840, 120 + random() * 360, 0.7 + random() * 0.7));
  }
  updateReadout();
}

function updateReadout() {
  bloomCount.textContent = blooms.length + (blooms.length === 1 ? ' bloom' : ' blooms');
  tempoReadout.textContent = tempoInput.value + ' BPM';
}

function drawStem(bloom, pulse, hue) {
  const sway = Math.sin(pulse + bloom.phase) * 12;
  ctx.beginPath();
  ctx.moveTo(bloom.x, canvas.height);
  ctx.quadraticCurveTo(bloom.x + sway * 0.4, bloom.y + 90, bloom.x + sway, bloom.y);
  ctx.strokeStyle = 'hsla(' + ((hue + 130) % 360) + ', 85%, 62%, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBloom(bloom, pulse, hue) {
  const age = Math.min(1, (performance.now() - bloom.born) / 900);
  const breathe = 0.82 + Math.sin(pulse * 1.7 + bloom.phase) * 0.12;
  const radius = bloom.radius * age * breathe;
  drawStem(bloom, pulse, hue);

  for (let petal = 0; petal < bloom.petals; petal += 1) {
    const angle = bloom.phase + (Math.PI * 2 * petal) / bloom.petals + pulse * 0.12;
    const x = bloom.x + Math.cos(angle) * radius * 0.55;
    const y = bloom.y + Math.sin(angle) * radius * 0.55;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius * 0.62);
    gradient.addColorStop(0, 'hsla(' + hue + ', 100%, 72%, 0.92)');
    gradient.addColorStop(0.55, 'hsla(' + ((hue + 48) % 360) + ', 100%, 58%, 0.48)');
    gradient.addColorStop(1, 'hsla(' + ((hue + 110) % 360) + ', 100%, 50%, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.62, radius * 0.34, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(bloom.x, bloom.y, Math.max(3, radius * 0.12), 0, Math.PI * 2);
  ctx.fillStyle = '#fff7fb';
  ctx.fill();
}

function draw(now) {
  if (!running) return;
  const elapsed = (now - startedAt) / 1000;
  const tempo = Number(tempoInput.value);
  const pulse = elapsed * (tempo / 60) * Math.PI;
  const hue = 318 + Number(hueInput.value) * Math.sin(elapsed * 0.16);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#0b0612');
  sky.addColorStop(0.62, '#120716');
  sky.addColorStop(1, '#050308');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(32, 217, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  blooms.forEach(function (bloom) { drawBloom(bloom, pulse, hue); });

  ctx.beginPath();
  for (let x = 0; x <= canvas.width; x += 8) {
    const y = canvas.height - 34 + Math.sin(x * 0.018 + pulse * 2) * 10;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(255, 42, 163, 0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();

  requestAnimationFrame(draw);
}

canvas.addEventListener('pointermove', function (event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  if (blooms.length < 140) blooms.push(makeBloom(x, y, 0.55));
  updateReadout();
});

canvas.addEventListener('pointerdown', function (event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  blooms.push(makeBloom(x, y, 1.35));
  updateReadout();
});

tempoInput.addEventListener('input', updateReadout);
densityInput.addEventListener('change', seedGarden);
hueInput.addEventListener('input', updateReadout);

pauseButton.addEventListener('click', function () {
  running = !running;
  pauseButton.textContent = running ? 'Pause' : 'Resume';
  if (running) {
    startedAt += performance.now() - pausedAt;
    requestAnimationFrame(draw);
  } else {
    pausedAt = performance.now();
  }
});

reseedButton.addEventListener('click', function () {
  seed = Math.floor(performance.now()) >>> 0;
  seedGarden();
});

seedGarden();
requestAnimationFrame(draw);
`;

const releaseChecklist = `# Signal Garden release checklist

- [x] Canvas renders without external assets
- [x] Pointer blooms work with mouse and touch
- [x] Tempo, density, and hue controls update live
- [ ] Capture a still frame for the project card
- [ ] Record a 12-second loop for the release note
- [ ] Check the small-screen layout at 390px

Demo note: these are sample project notes inside the seeded demo
workspace. They describe this fictional sample only.
`;

export const DEMO_SAMPLE_FILES: readonly DemoSampleFile[] = [
  { path: 'README.md', language: 'Markdown', description: 'Project overview and run notes', content: readme },
  { path: 'index.html', language: 'HTML', description: 'Controls and canvas shell', content: indexHtml },
  { path: 'styles.css', language: 'CSS', description: 'Studio surface and control styling', content: styles },
  { path: 'src/garden.js', language: 'JavaScript', description: 'Animation engine and pointer blooms', content: gardenJs },
  { path: 'notes/release-checklist.md', language: 'Markdown', description: 'Sample project working notes', content: releaseChecklist },
];

export function demoSampleFile(path: string): DemoSampleFile {
  return DEMO_SAMPLE_FILES.find(file => file.path === path) ?? DEMO_SAMPLE_FILES[0];
}

/**
 * Assemble the sample's own files into one sandboxed preview document.
 * The result is meant for an iframe with `sandbox="allow-scripts"` and
 * deliberately no same-origin access.
 */
export function buildDemoSamplePreviewHtml(): string {
  return indexHtml
    .replace('<link rel="stylesheet" href="styles.css" />', `<style>\n${styles}\n</style>`)
    .replace('<script src="src/garden.js"></script>', `<script>\n${gardenJs}\n</script>`);
}

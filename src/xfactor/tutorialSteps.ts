/** Tutorial content + completion storage (Phase 3, M8/P6). */

export const TUTORIAL_KEY = 'xfactor-os-tutorial-v1';

export const TUTORIAL_STEPS = [
  {
    kicker: '01 // THE FLOOR',
    title: 'THROW THE MESS SOMEWHERE.',
    body: 'Projects, problems, experiments, and obsessions become Incidents. Drag them around freely; the data underneath stays structured.',
    hint: 'Click an Incident instead of dragging it to open its Blackbox dossier.',
    target: '.xf-floor',
  },
  {
    kicker: '02 // BLACKBOX',
    title: 'ONE THING. ALL ITS CONTEXT.',
    body: 'The Blackbox is the editable dossier for the selected Incident: name, description, status, priority, heat, tags, next move, tasks, relationships, linked assets, and activity.',
    hint: 'If the Floor is empty, create an Incident first and this panel becomes its control room.',
    target: '.xf-blackbox',
  },
  {
    kicker: '03 // HOTWIRE + SIGNAL',
    title: 'CAPTURE BEFORE YOU ORGANIZE.',
    body: 'Hotwire is the always-available capture strip. Burn in a spark, task, note, or link. Signal is the inbox where you edit, route, pin, complete, and clean up those captures.',
    hint: 'Ctrl/Cmd + J jumps straight to Signal.',
    target: '.xf-hotwire',
  },
  {
    kicker: '04 // PILES',
    title: 'ORGANIZED DISORGANIZATION.',
    body: 'Shift-select multiple Incidents and pile them together. Piles overlap instead of forcing one rigid folder hierarchy, so the same Incident can belong in more than one context.',
    hint: 'STACK IT restores order. RIOT MODE deliberately wrecks the layout without losing data.',
    target: '.xf-rail',
  },
  {
    kicker: '05 // BLACK VAULT + DESIGN LAB',
    title: 'KEEP THE STUFF WITH THE REASON IT EXISTS.',
    body: 'Vault stores files, links, references, and Design Lab output. Design Lab is the creative suite. Work created while an Incident is selected can stay attached to that Incident.',
    hint: 'Use the left rail to open LAB or VAULT at any time.',
    target: '.xf-rail',
  },
  {
    kicker: '06 // TAPE + BACKUP',
    title: 'THE MESS HAS A MEMORY.',
    body: 'Tape is the operational history. From there you can export a full workspace backup or restore one later. Local work keeps functioning even if cloud sync is unavailable.',
    hint: 'Back up before major experiments or before moving machines.',
    target: '.xf-rail',
  },
  {
    kicker: '07 // COMMAND DECK',
    title: 'DON’T HUNT FOR BUTTONS.',
    body: 'Ctrl/Cmd + K opens the Command Deck. Try natural commands like “NEW PROJECT MONSTER X”, “TASK SHIP THE BUILD”, “OPEN VAULT”, or “FIND AUDIO”.',
    hint: 'The small TOUR button in the top bar replays this tutorial whenever you want.',
    target: '.xf-command',
  },
] as const;

export function tutorialCompleted(): boolean {
  try { return localStorage.getItem(TUTORIAL_KEY) === 'complete'; } catch { return false; }
}

export function markTutorialComplete(): void {
  try { localStorage.setItem(TUTORIAL_KEY, 'complete'); } catch { /* storage may be blocked */ }
}

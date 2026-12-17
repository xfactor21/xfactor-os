import type { SignalType } from './domain';

/**
 * Command Deck grammar (Phase 4, Command Deck 2.0).
 *
 * Argument-aware forms on top of the original grammar:
 * - `pile <incident> with <incident>` — pile two incidents together
 *   (names resolve fuzzily at dispatch; the parser keeps raw text)
 * - `task <text> due <day>` — capture a task with a due date
 *   (today / tomorrow / weekday / `next <weekday>`)
 * - `open <incident>` — open an incident dossier by name
 * - `capture <text>` — Hotwire capture (spark)
 * - `?` / `help` — the help overlay
 *
 * Malformed input returns a typed `error` with a helpful message
 * and an example — never a crash, never a silent no-op. Text that
 * is not a command at all returns `unknown` and the palette treats
 * it as fuzzy search.
 */

export type RoomTarget = 'signal' | 'piles' | 'vault' | 'terminal' | 'lab' | 'tape' | 'floor' | 'files' | 'browser' | 'settings' | 'trash';

export type ParsedCommand =
  | { type: 'riot' }
  | { type: 'stack' }
  | { type: 'new-incident'; name?: string }
  | { type: 'capture'; text: string; signalType: SignalType; dueAt?: number }
  | { type: 'open'; target: RoomTarget }
  | { type: 'open-incident'; name: string }
  | { type: 'pile'; first: string; second: string }
  | { type: 'search'; query: string }
  | { type: 'help' }
  | { type: 'error'; message: string; example: string }
  | { type: 'unknown' };

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

function endOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * Resolve a `due <day>` phrase to an end-of-day timestamp.
 * `friday` = the coming Friday (today counts when today is Friday);
 * `next friday` = the Friday of next week (strictly after this
 * week's). Returns null for unrecognized phrases.
 */
export function resolveDueDay(phrase: string, now: number = Date.now()): number | null {
  const clean = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return null;
  const dayMs = 24 * 60 * 60 * 1000;
  if (clean === 'today') return endOfDay(now);
  if (clean === 'tomorrow') return endOfDay(now + dayMs);
  const nextMatch = clean.match(/^next\s+(\w+)$/);
  const weekdayWord = nextMatch ? nextMatch[1] : clean;
  const target = WEEKDAYS[weekdayWord];
  if (target === undefined) return null;
  const todayDow = new Date(now).getDay();
  let delta = (target - todayDow + 7) % 7;
  if (nextMatch) delta = delta === 0 ? 7 : delta + 7;
  return endOfDay(now + delta * dayMs);
}

const ROOM_ALIASES: Record<string, RoomTarget> = {
  floor: 'floor', deck: 'floor',
  signal: 'signal',
  piles: 'piles', pile: 'piles',
  vault: 'vault',
  terminal: 'terminal', term: 'terminal', workbench: 'terminal', build: 'terminal',
  lab: 'lab', studio: 'lab', 'design lab': 'lab',
  tape: 'tape', activity: 'tape',
  files: 'files', 'file explorer': 'files',
  browser: 'browser', web: 'browser',
  settings: 'settings',
  trash: 'trash',
};

export function parseCommand(raw: string, now: number = Date.now()): ParsedCommand {
  const value = raw.trim();
  const q = value.toLowerCase();
  if (!q) return { type: 'unknown' };
  if (q === '?' || q === 'help' || q === 'commands') return { type: 'help' };
  if (/^(riot|scatter|make (a )?mess)$/.test(q)) return { type: 'riot' };
  if (/^(stack|stack it|organize|restore order)$/.test(q)) return { type: 'stack' };

  const project = value.match(/^(?:new|create|throw in)\s+(?:incident|project)\s+(.+)$/i);
  if (project) return { type: 'new-incident', name: project[1].trim() };
  if (/^(?:new|create)\s+(?:incident|project)$/i.test(value)) return { type: 'new-incident' };

  // pile <incident> with <incident>
  const pileMatch = value.match(/^pile\s+(.+?)\s+with\s+(.+)$/i);
  if (pileMatch) {
    const first = pileMatch[1].trim();
    const second = pileMatch[2].trim();
    if (!first || !second) return { type: 'error', message: 'PILE needs two incidents: pile <incident> with <incident>.', example: 'pile Monster X with Design Lab' };
    return { type: 'pile', first, second };
  }
  if (/^pile\b/i.test(value)) {
    return { type: 'error', message: 'PILE needs two incidents separated by WITH.', example: 'pile Monster X with Design Lab' };
  }

  // capture family, with optional `due <day>` on tasks
  const capture = value.match(/^(capture|spark|task|note|link)\s+(.+)$/i);
  if (capture) {
    const verb = capture[1].toLowerCase();
    const signalType: SignalType = verb === 'capture' ? 'spark' : (verb as SignalType);
    let text = capture[2].trim();
    if (signalType === 'task') {
      if (/^due\s+/i.test(text)) {
        return { type: 'error', message: 'TASK needs text before DUE.', example: 'task call supplier due friday' };
      }
      const dueMatch = text.match(/^(.*?)\s+due\s+(.+)$/i);
      if (dueMatch) {
        const dueAt = resolveDueDay(dueMatch[2], now);
        if (dueAt === null) {
          return { type: 'error', message: `“${dueMatch[2].trim()}” is not a day I know. Use today, tomorrow, a weekday, or next <weekday>.`, example: 'task call supplier due friday' };
        }
        text = dueMatch[1].trim();
        if (!text) return { type: 'error', message: 'TASK needs text before DUE.', example: 'task call supplier due friday' };
        return { type: 'capture', text, signalType, dueAt };
      }
      if (/\bdue\s*$/i.test(text)) {
        return { type: 'error', message: 'DUE needs a day after it.', example: 'task call supplier due friday' };
      }
    }
    return { type: 'capture', text, signalType };
  }
  if (/^(capture|spark|task|note|link)$/i.test(value)) {
    return { type: 'error', message: `${value.toUpperCase()} needs text to capture.`, example: 'task call supplier due friday' };
  }

  // open <room> | open <incident>
  const open = value.match(/^(?:open|go to|show)\s+(.+)$/i);
  if (open) {
    const target = open[1].trim().toLowerCase().replace(/\s+/g, ' ');
    const room = ROOM_ALIASES[target];
    if (room) return { type: 'open', target: room };
    return { type: 'open-incident', name: open[1].trim() };
  }
  if (/^(?:open|go to|show)$/i.test(value)) {
    return { type: 'error', message: 'OPEN needs a room or an incident name.', example: 'open vault — or — open Monster X' };
  }

  const search = value.match(/^(?:find|search)\s+(.+)$/i);
  if (search) return { type: 'search', query: search[1].trim() };
  return { type: 'unknown' };
}

/* ---------------- Typed dispatch (P10) ---------------- */

/** Actions the shell supplies; the dispatch map routes parsed commands to them. */
export interface CommandActions {
  riot: () => void;
  stack: () => void;
  newIncident: (name?: string) => void;
  capture: (text: string, signalType: SignalType, dueAt?: number) => void;
  openRoom: (target: RoomTarget) => void;
  openIncident: (name: string) => void;
  pile: (first: string, second: string) => void;
  search: (query: string) => void;
  help: () => void;
  error: (message: string, example: string) => void;
  unknown: () => void;
}

export type CommandDispatch = {
  [K in ParsedCommand['type']]: (command: Extract<ParsedCommand, { type: K }>) => void;
};

/** Build the typed dispatch map; every command type has exactly one handler. */
export function createCommandDispatch(actions: CommandActions): CommandDispatch {
  return {
    riot: () => actions.riot(),
    stack: () => actions.stack(),
    'new-incident': command => actions.newIncident(command.name),
    capture: command => actions.capture(command.text, command.signalType, command.dueAt),
    open: command => actions.openRoom(command.target),
    'open-incident': command => actions.openIncident(command.name),
    pile: command => actions.pile(command.first, command.second),
    search: command => actions.search(command.query),
    help: () => actions.help(),
    error: command => actions.error(command.message, command.example),
    unknown: () => actions.unknown(),
  };
}

/** Run one parsed command through the dispatch map. */
export function dispatchCommand(dispatch: CommandDispatch, command: ParsedCommand): void {
  (dispatch[command.type] as (c: ParsedCommand) => void)(command);
}

/** Human due label for task rows: TODAY / TOMORROW / weekday / date, + OVERDUE. */
export function dueLabel(dueAt: number, now: number = Date.now()): string {
  const dayMs = 24 * 60 * 60 * 1000;
  const startToday = new Date(now); startToday.setHours(0, 0, 0, 0);
  const dueDay = new Date(dueAt); dueDay.setHours(0, 0, 0, 0);
  const deltaDays = Math.round((dueDay.getTime() - startToday.getTime()) / dayMs);
  const overdue = dueAt < now && deltaDays < 0;
  const base = deltaDays === 0 ? 'TODAY'
    : deltaDays === 1 ? 'TOMORROW'
    : deltaDays === -1 ? 'YESTERDAY'
    : deltaDays > 1 && deltaDays < 7 ? dueDay.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()
    : dueDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  return overdue ? `${base} · OVERDUE` : base;
}

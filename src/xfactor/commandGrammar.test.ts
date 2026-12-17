import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCommandDispatch, dispatchCommand, dueLabel, parseCommand, resolveDueDay,
  type CommandActions,
} from './commandGrammar';
import { frequentCommands, loadCommandHistory, recentCommands, recordCommandUse } from './commandHistory';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

// Tuesday Dec 15, 2026 (local), matching the build date.
const TUE = new Date(2026, 11, 15, 10, 0, 0).getTime();
const WED = new Date(2026, 11, 16, 10, 0, 0).getTime();
const FRI = new Date(2026, 11, 18, 10, 0, 0).getTime();

describe('resolveDueDay', () => {
  it('resolves today/tomorrow/weekdays to end-of-day', () => {
    expect(new Date(resolveDueDay('today', TUE)!).getDate()).toBe(15);
    expect(new Date(resolveDueDay('tomorrow', TUE)!).getDate()).toBe(16);
    const friday = new Date(resolveDueDay('friday', WED)!);
    expect(friday.getDay()).toBe(5);
    expect(friday.getDate()).toBe(18);
    expect(friday.getHours()).toBe(23);
  });

  it('a weekday named today resolves to today; NEXT pushes a week', () => {
    expect(new Date(resolveDueDay('friday', FRI)!).getDate()).toBe(18);
    expect(new Date(resolveDueDay('next friday', FRI)!).getDate()).toBe(25);
    expect(new Date(resolveDueDay('next friday', WED)!).getDate()).toBe(25);
    expect(new Date(resolveDueDay('monday', WED)!).getDate()).toBe(21);
  });

  it('rejects unknown phrases', () => {
    expect(resolveDueDay('someday', TUE)).toBeNull();
    expect(resolveDueDay('', TUE)).toBeNull();
    expect(resolveDueDay('next week', TUE)).toBeNull();
  });
});

describe('parseCommand — Phase 4 forms', () => {
  it('task … due <day> carries text + due date', () => {
    const parsed = parseCommand('task call supplier due friday', WED);
    expect(parsed.type).toBe('capture');
    if (parsed.type !== 'capture') return;
    expect(parsed.text).toBe('call supplier');
    expect(parsed.signalType).toBe('task');
    expect(new Date(parsed.dueAt!).getDate()).toBe(18);
  });

  it('plain captures keep working (release-smoke contract)', () => {
    expect(parseCommand('capture Fix The Mix')).toMatchObject({ type: 'capture', text: 'Fix The Mix', signalType: 'spark' });
    expect(parseCommand('task Ship The Build')).toMatchObject({ type: 'capture', signalType: 'task' });
    expect(parseCommand('new project Monster X')).toMatchObject({ type: 'new-incident', name: 'Monster X' });
    expect(parseCommand('open terminal')).toMatchObject({ type: 'open', target: 'terminal' });
    expect(parseCommand('open tape')).toMatchObject({ type: 'open', target: 'tape' });
    expect(parseCommand('find Monster X')).toMatchObject({ type: 'search', query: 'Monster X' });
    expect(parseCommand('riot').type).toBe('riot');
  });

  it('pile <a> with <b> parses both names, preserving casing', () => {
    expect(parseCommand('pile Monster X with Design Lab')).toEqual({ type: 'pile', first: 'Monster X', second: 'Design Lab' });
  });

  it('open <incident> vs open <room>', () => {
    expect(parseCommand('open vault')).toMatchObject({ type: 'open', target: 'vault' });
    expect(parseCommand('open trash')).toMatchObject({ type: 'open', target: 'trash' });
    expect(parseCommand('open Monster X')).toEqual({ type: 'open-incident', name: 'Monster X' });
    expect(parseCommand('open design lab')).toMatchObject({ type: 'open', target: 'lab' });
  });

  it('? and help open help', () => {
    expect(parseCommand('?').type).toBe('help');
    expect(parseCommand('help').type).toBe('help');
  });

  it('malformed input returns helpful errors, never throws', () => {
    const cases: Array<[string, RegExp]> = [
      ['pile Monster X', /WITH/],
      ['pile', /two incidents/i],
      ['task call supplier due', /DUE needs a day/],
      ['task call supplier due someday', /not a day/],
      ['task due friday', /needs text/i],
      ['task', /needs text/i],
      ['capture', /needs text/i],
      ['open', /OPEN needs/],
    ];
    for (const [input, pattern] of cases) {
      const parsed = parseCommand(input, WED);
      expect(parsed.type, input).toBe('error');
      if (parsed.type === 'error') {
        expect(parsed.message).toMatch(pattern);
        expect(parsed.example.length).toBeGreaterThan(0);
      }
    }
    expect(parseCommand('').type).toBe('unknown');
    expect(parseCommand('some random words').type).toBe('unknown');
  });
});

describe('typed dispatch (P10)', () => {
  function fakeActions(): CommandActions {
    return {
      riot: vi.fn(), stack: vi.fn(), newIncident: vi.fn(), capture: vi.fn(),
      openRoom: vi.fn(), openIncident: vi.fn(), pile: vi.fn(), search: vi.fn(),
      help: vi.fn(), error: vi.fn(), unknown: vi.fn(),
    };
  }

  it('routes every command type to exactly one handler', () => {
    const actions = fakeActions();
    const dispatch = createCommandDispatch(actions);
    dispatchCommand(dispatch, parseCommand('task call supplier due friday', WED));
    expect(actions.capture).toHaveBeenCalledWith('call supplier', 'task', expect.any(Number));
    dispatchCommand(dispatch, parseCommand('pile A with B'));
    expect(actions.pile).toHaveBeenCalledWith('A', 'B');
    dispatchCommand(dispatch, parseCommand('open Monster X'));
    expect(actions.openIncident).toHaveBeenCalledWith('Monster X');
    dispatchCommand(dispatch, parseCommand('open vault'));
    expect(actions.openRoom).toHaveBeenCalledWith('vault');
    dispatchCommand(dispatch, parseCommand('pile A'));
    expect(actions.error).toHaveBeenCalled();
    dispatchCommand(dispatch, parseCommand('?'));
    expect(actions.help).toHaveBeenCalled();
    dispatchCommand(dispatch, parseCommand('random words'));
    expect(actions.unknown).toHaveBeenCalled();
  });
});

describe('dueLabel', () => {
  it('labels today/tomorrow/weekday/overdue honestly', () => {
    expect(dueLabel(resolveDueDay('today', WED)!, WED)).toBe('TODAY');
    expect(dueLabel(resolveDueDay('tomorrow', WED)!, WED)).toBe('TOMORROW');
    expect(dueLabel(resolveDueDay('friday', WED)!, WED)).toBe('FRIDAY');
    const yesterday = resolveDueDay('today', WED)! - 24 * 60 * 60 * 1000;
    expect(dueLabel(yesterday, WED)).toContain('OVERDUE');
  });
});

describe('command history (recents + frequent)', () => {
  it('recents order updates after use; frequent ranks by count then recency', () => {
    recordCommandUse('Floor', 1000);
    recordCommandUse('Vault', 2000);
    recordCommandUse('Floor', 3000);
    const history = loadCommandHistory();
    expect(recentCommands(history)).toEqual(['Floor', 'Vault']);
    expect(frequentCommands(history)).toEqual(['Floor', 'Vault']);
    recordCommandUse('Vault', 4000);
    recordCommandUse('Vault', 5000);
    const updated = loadCommandHistory();
    expect(recentCommands(updated)).toEqual(['Vault', 'Floor']);
    expect(frequentCommands(updated)).toEqual(['Vault', 'Floor']);
  });

  it('persists across loads and ignores blanks', () => {
    recordCommandUse('  ', 1000);
    expect(loadCommandHistory()).toEqual([]);
    recordCommandUse('Tape', 1000);
    expect(loadCommandHistory()).toHaveLength(1);
  });
});

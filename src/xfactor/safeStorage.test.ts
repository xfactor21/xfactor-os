import { beforeEach, describe, expect, it } from 'vitest';
import { classifyStorageError, parsePaneWidth, safeGetItem, safeSetItem, storageFailureMessage } from './safeStorage';
import { failStorageWritesWith, resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

describe('safeSetItem (M6)', () => {
  it('writes successfully', () => {
    expect(safeSetItem('k', 'v')).toEqual({ ok: true });
    expect(safeGetItem('k')).toBe('v');
  });

  it('quota failures return a typed result instead of throwing', () => {
    failStorageWritesWith(new DOMException('The quota has been exceeded.', 'QuotaExceededError'));
    const result = safeSetItem('k', 'v');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('quota');
  });

  it('other failures classify as unavailable', () => {
    failStorageWritesWith(new Error('storage is disabled'));
    const result = safeSetItem('k', 'v');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unavailable');
  });

  it('classifyStorageError recognizes legacy quota codes', () => {
    expect(classifyStorageError({ code: 22 })).toBe('quota');
    expect(classifyStorageError({ code: 1014 })).toBe('quota');
    expect(classifyStorageError(new Error('nope'))).toBe('unavailable');
  });

  it('quota copy tells the user what to do', () => {
    expect(storageFailureMessage('quota')).toContain('EXPORT A BACKUP');
    expect(storageFailureMessage('unavailable')).toContain('UNAVAILABLE');
  });
});

describe('parsePaneWidth (M16)', () => {
  it('corrupt values fall back to the default, never NaN', () => {
    expect(parsePaneWidth('banana', 220, 160, 360)).toBe(220);
    expect(parsePaneWidth(null, 360, 260, 640)).toBe(360);
    expect(parsePaneWidth('', 220, 160, 360)).toBe(220);
  });

  it('valid values clamp into range', () => {
    expect(parsePaneWidth('300', 220, 160, 360)).toBe(300);
    expect(parsePaneWidth('9999', 220, 160, 360)).toBe(360);
    expect(parsePaneWidth('10', 220, 160, 360)).toBe(160);
  });
});

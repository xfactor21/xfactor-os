import { describe, expect, it } from 'vitest';
import { isValidEmail, validateAccountInput } from './accountValidation';

describe('account validation (P4)', () => {
  it('empty password is caught inline for sign-in and sign-up', () => {
    expect(validateAccountInput('signin', 'chris@example.com', '')).toContain('PASSWORD');
    expect(validateAccountInput('signup', 'chris@example.com', '')).toContain('PASSWORD');
  });

  it('malformed emails are caught before submit', () => {
    for (const email of ['', 'not-an-email', 'a@b', 'a b@example.com', '@example.com']) {
      expect(validateAccountInput('signin', email, 'secret1')).not.toBeNull();
    }
    expect(isValidEmail('chris@planet-x.co')).toBe(true);
  });

  it('valid sign-in input passes; magic link needs no password', () => {
    expect(validateAccountInput('signin', 'chris@example.com', 'secret1')).toBeNull();
    expect(validateAccountInput('magic', 'chris@example.com', '')).toBeNull();
  });

  it('sign-up enforces the minimum password length', () => {
    expect(validateAccountInput('signup', 'chris@example.com', 'short')).toContain('6 CHARACTERS');
    expect(validateAccountInput('signup', 'chris@example.com', 'longenough')).toBeNull();
  });
});

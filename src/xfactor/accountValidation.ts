/**
 * Account panel validation (Phase 2, P4). Inline, before submit —
 * never dependent on a Supabase error string to tell the user their
 * password field is empty.
 */

export type AccountMode = 'signin' | 'signup' | 'magic';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

/** Returns an inline error message, or null when the input may submit. */
export function validateAccountInput(mode: AccountMode, email: string, password: string): string | null {
  const trimmedEmail = email.trim();
  if (!trimmedEmail) return 'ENTER AN EMAIL ADDRESS.';
  if (!isValidEmail(trimmedEmail)) return 'THAT EMAIL ADDRESS DOES NOT LOOK COMPLETE — CHECK FOR A MISSING @ OR DOMAIN.';
  if (mode === 'magic') return null;
  if (!password) return 'ENTER A PASSWORD.';
  if (mode === 'signup' && password.length < 6) return 'CHOOSE A PASSWORD OF AT LEAST 6 CHARACTERS.';
  return null;
}

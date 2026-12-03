import { describe, expect, it } from 'vitest';
import { isRetryable } from '@shared/types';
import { pollDelay, POLL_FOCUSED_MS, POLL_VISIBLE_MS, retryDelay } from './useMindmapSync';

describe('cadence de relecture', () => {
  it('5 s au premier plan, 15 s visible, rien quand la fenêtre est réduite', () => {
    expect(pollDelay(false, true)).toBe(POLL_FOCUSED_MS);
    expect(pollDelay(false, false)).toBe(POLL_VISIBLE_MS);
    expect(pollDelay(true, true)).toBeNull();
  });
});

describe('hors ligne', () => {
  it('réessais de plus en plus espacés, 30 s au plus', () => {
    expect([0, 1, 2, 3, 4, 10].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });
  it('seules les erreurs où rien n’a été écrit sont réessayées', () => {
    expect(isRetryable({ code: 'network', message: '' })).toBe(true);
    expect(isRetryable({ code: 'busy', message: '' })).toBe(true);
    expect(isRetryable({ code: 'timeout', message: '' })).toBe(false);
    expect(isRetryable({ code: 'unknown', message: '' })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { pollDelay, POLL_FOCUSED_MS, POLL_VISIBLE_MS } from './useMindmapSync';

describe('cadence de relecture', () => {
  it('5 s au premier plan, 15 s visible, rien quand la fenêtre est réduite', () => {
    expect(pollDelay(false, true)).toBe(POLL_FOCUSED_MS);
    expect(pollDelay(false, false)).toBe(POLL_VISIBLE_MS);
    expect(pollDelay(true, true)).toBeNull();
  });
});

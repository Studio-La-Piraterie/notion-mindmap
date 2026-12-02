import { describe, expect, it, vi } from 'vitest';
import { createRateLimiter } from './rate-limit';

describe('createRateLimiter', () => {
  it('espace le départ des tâches d’au moins l’intervalle', async () => {
    vi.useFakeTimers();
    try {
      const schedule = createRateLimiter(100, () => Date.now());
      const starts: number[] = [];
      const t0 = Date.now();
      const all = Promise.all([0, 1, 2].map(() => schedule(async () => { starts.push(Date.now() - t0); })));
      await vi.advanceTimersByTimeAsync(500);
      await all;
      expect(starts).toEqual([0, 100, 200]);
    } finally {
      vi.useRealTimers();
    }
  });
});

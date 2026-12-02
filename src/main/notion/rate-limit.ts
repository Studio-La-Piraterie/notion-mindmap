// Limite le débit vers l'API Notion (~3 requêtes/s en moyenne) en espaçant le départ des requêtes.

export function createRateLimiter(minIntervalMs: number, now: () => number = Date.now) {
  let nextSlot = 0;
  return async function schedule<T>(task: () => Promise<T>): Promise<T> {
    const t = now();
    const start = Math.max(t, nextSlot);
    nextSlot = start + minIntervalMs;
    if (start > t) await new Promise((r) => setTimeout(r, start - t));
    return task();
  };
}

/** fetch limité, à passer au client Notion pour que toutes ses requêtes passent par la file. */
export function rateLimitedFetch(minIntervalMs = 340): typeof fetch {
  const schedule = createRateLimiter(minIntervalMs);
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
    schedule(() => fetch(input, init))) as typeof fetch;
}

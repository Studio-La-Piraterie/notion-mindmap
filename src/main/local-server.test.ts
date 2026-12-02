import { describe, expect, it } from 'vitest';
import { isLocalHost, openRequestId } from './local-server';

const ID = '42a6f18e4aec81fda03bc476614b3af6';

describe('serveur local', () => {
  it('reconnaît /open/<id>, avec ou sans tirets', () => {
    expect(openRequestId(`/open/${ID}`)).toBe(ID);
    expect(openRequestId('/open/42A6F18E-4AEC-81FD-A03B-C476614B3AF6/')).toBe(ID);
    expect(openRequestId(`/open/${ID}?from=notion`)).toBe(ID);
  });
  it('refuse tout le reste', () => {
    for (const p of ['/', '/open/', `/open/${ID}/x`, `/open/${ID.slice(1)}`, `/open/${ID}0`, `/../open/${ID}`, `/open/${ID.replace('a', 'z')}`, undefined]) {
      expect(openRequestId(p)).toBeNull();
    }
  });
  it('n’accepte que localhost / 127.0.0.1 sur son port', () => {
    expect(isLocalHost('localhost:47615', 47615)).toBe(true);
    expect(isLocalHost('127.0.0.1:47615', 47615)).toBe(true);
    expect(isLocalHost('evil.example:47615', 47615)).toBe(false);
    expect(isLocalHost('localhost:8080', 47615)).toBe(false);
    expect(isLocalHost(undefined, 47615)).toBe(false);
  });
});

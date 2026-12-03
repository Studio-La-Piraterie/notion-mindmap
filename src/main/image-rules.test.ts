import { describe, expect, it } from 'vitest';
import { imageFileName, isFetchableImageUrl, needsScan, RESCAN_MS, sourceKey } from './image-rules';

const T = '2026-12-03T10:00:00.000Z';
const entry = (over: object = {}) => ({ edited: T, at: 0, source: null, file: null, ...over });

describe('needsScan', () => {
  it('page jamais lue', () => expect(needsScan(undefined, T, null, 0)).toBe(true));
  it('pas plus d’une fois par minute', () => expect(needsScan(entry({ edited: 'old' }), T, null, RESCAN_MS - 1)).toBe(false));
  it('page modifiée depuis', () => {
    const after = Date.parse(T) + 60_000;
    expect(needsScan(entry({ edited: 'old', at: after }), T, undefined, after + RESCAN_MS)).toBe(true);
    expect(needsScan(entry({ at: after }), T, undefined, after + RESCAN_MS)).toBe(false);
  });
  it('lue pendant la minute de la modification (heure arrondie par Notion) : relue une fois', () => {
    const during = Date.parse(T) + 20_000;
    expect(needsScan(entry({ at: during }), T, undefined, during + RESCAN_MS)).toBe(true);
  });
  it('couverture : seulement si elle change (lien signé ignoré)', () => {
    const e = entry({ edited: 'old', source: 'https://s3/x/a.png' });
    expect(needsScan(e, T, 'https://s3/x/a.png?X-Amz-Signature=2', RESCAN_MS)).toBe(false);
    expect(needsScan(e, T, 'https://s3/x/b.png?X-Amz-Signature=2', RESCAN_MS)).toBe(true);
  });
});

describe('outils', () => {
  it('clé de source', () => {
    expect(sourceKey('https://a/b.png?sig=1#x', null)).toBe('https://a/b.png');
    expect(sourceKey('https://a/b.png?sig=1', 'blk')).toBe('blk:https://a/b.png');
  });
  it('nom de fichier', () => expect(imageFileName('ABB1707F-d852', 5, 'jpg')).toBe('abb1707fd852-5.jpg'));
  it('liens téléchargeables', () => {
    expect(isFetchableImageUrl('https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png')).toBe(true);
    for (const u of ['file:///C:/x.png', 'http://localhost:3000/a.png', 'http://127.0.0.1/a', 'http://192.168.1.2/a', 'http://[::1]/a', 'javascript:1', 'pas un lien'])
      expect(isFetchableImageUrl(u)).toBe(false);
  });
});

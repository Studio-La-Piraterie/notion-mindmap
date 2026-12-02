import { describe, expect, it } from 'vitest';
import type { MindmapNode } from '@shared/types';
import { changesSince, mergeChanged } from './incremental';

const n = (id: string, lastEditedTime: string, name = id): MindmapNode => ({
  id,
  name,
  kind: 'page',
  target: null,
  x: 0,
  y: 0,
  color: null,
  links: [],
  icon: null,
  url: '',
  lastEditedTime,
});

describe('relecture rapide', () => {
  it('relit depuis la modification la plus récente vue dans Notion, moins 2 minutes', () => {
    const nodes = [n('a', '2026-12-02T10:00:00.000Z'), n('b', '2026-12-02T10:05:00.000Z')];
    expect(changesSince(nodes, '2026-12-02T12:00:00.000Z')).toBe('2026-12-02T10:03:00.000Z');
  });
  it('mindmap vide : part de la date de la dernière lecture', () => {
    expect(changesSince([], '2026-12-02T12:00:00.000Z')).toBe('2026-12-02T11:58:00.000Z');
  });
  it('remplace les nœuds modifiés et ajoute les nouveaux à la fin', () => {
    const prev = [n('a', 't1'), n('b', 't1'), n('c', 't1')];
    const out = mergeChanged(prev, [n('d', 't2', 'nouveau'), n('b', 't2', 'B modifié')]);
    expect(out.map((x) => x.name)).toEqual(['a', 'B modifié', 'c', 'nouveau']);
    expect(out[0]).toBe(prev[0]);
  });
});

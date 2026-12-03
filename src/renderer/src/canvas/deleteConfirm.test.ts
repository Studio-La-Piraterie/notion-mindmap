import { describe, expect, it } from 'vitest';
import type { MindmapNode } from '@shared/types';
import { deleteConfirmText } from './editing';

const node = (over: Partial<MindmapNode>): MindmapNode => ({
  id: 'a', name: 'Test', kind: 'page', target: null, x: 0, y: 0, color: null, links: [], icon: null, url: '', lastEditedTime: '', ...over,
});

describe('deleteConfirmText', () => {
  it('confirmation pour une page-nœud', () => {
    expect(deleteConfirmText([node({})])).toMatch(/^Mettre « Test » à la corbeille Notion \?/);
    expect(deleteConfirmText([node({ name: '' })])).toMatch(/« Sans titre »/);
  });
  it('pas de question pour post-its, textes et raccourcis', () => {
    expect(deleteConfirmText([node({ shape: 'sticky' }), node({ kind: 'text' }), node({ kind: 'shortcut' })])).toBeNull();
    expect(deleteConfirmText([])).toBeNull();
  });
  it('sélection mêlée : les pages comptées, les autres signalés', () => {
    expect(deleteConfirmText([node({}), node({ id: 'b' }), node({ kind: 'text' })])).toMatch(/^Mettre 2 nœuds \(et 1 autre élément\) à la corbeille/);
    expect(deleteConfirmText([node({}), node({ shape: 'sticky' }), node({ kind: 'shortcut' })])).toMatch(/« Test » \(et 2 autres éléments\)/);
  });
});

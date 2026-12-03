import { describe, expect, it } from 'vitest';
import type { MindmapData, MindmapNode } from '@shared/types';
import type { MindmapSchema } from '@shared/props';
import { cardView, hasCardContent, isCardNode, nodeValue, renamePropValues, schemaAfter, setNodeValues, valueText, withNewOptions } from './card';
import { opPatch } from './history';

const node = (over: Partial<MindmapNode> = {}): MindmapNode => ({
  id: 'a', name: 'Direction Artistique', kind: 'page', target: null, x: 0, y: 0, color: null, links: [], icon: '🧑‍🎨', url: '', lastEditedTime: '', ...over,
});
const schema: MindmapSchema = {
  tags: [{ name: 'Visuel', color: 'brown' }],
  props: [
    { name: 'Avancement', type: 'status', options: [{ name: 'Need Review', color: 'yellow' }], hidden: false },
    { name: 'Budget', type: 'number', options: [], hidden: false },
    { name: 'Secret', type: 'text', options: [], hidden: true },
    { name: 'Fait', type: 'checkbox', options: [], hidden: false },
  ],
};

describe('cardView', () => {
  it('comme une carte de galerie Notion : tags puis statut en pastilles, le reste en champs', () => {
    const v = cardView(node({ tags: ['Visuel', 'Inconnu'], props: { Avancement: 'Need Review', Budget: 1200, Secret: 'x', Fait: false }, description: ' Réf ', image: 'mindmap-img://img/a.jpg' }), schema);
    expect(v.chips).toEqual([
      { label: 'Visuel', color: 'brown' },
      { label: 'Inconnu', color: 'default' },
      { label: 'Need Review', color: 'yellow' },
    ]);
    expect(v.fields).toEqual([{ label: 'Budget', text: (1200).toLocaleString('fr-FR'), type: 'number' }]);
    expect(v.description).toBe('Réf');
    expect(v.image).toBe('mindmap-img://img/a.jpg');
  });
  it('rien de rempli : pas de fiche', () => {
    expect(hasCardContent(cardView(node(), schema))).toBe(false);
    expect(hasCardContent(cardView(node({ props: { Avancement: 'Need Review' } }), schema))).toBe(true);
  });
  it('formes en fiche', () => {
    expect(isCardNode(node())).toBe(true);
    expect(isCardNode(node({ shape: 'sticky' }))).toBe(false);
    expect(isCardNode(node({ kind: 'shortcut' }))).toBe(false);
  });
  it('textes des valeurs', () => {
    expect(valueText('url', 'https://www.notion.so/page')).toBe('notion.so/…');
    expect(valueText('url', 'mailto:a@b.c')).toBe('a@b.c');
    expect(valueText('checkbox', true)).toBe('✓');
  });
});

describe('modifications locales', () => {
  const data = (): MindmapData => ({ dataSourceId: 'ds', nodes: [node({ props: { Budget: 3 } })], schema, fetchedAt: '' });
  it('valeurs par nom de propriété', () => {
    const d = setNodeValues('a', { Description: 'D', Tags: ['Visuel'], Budget: null })(data());
    expect(d.nodes[0]).toMatchObject({ description: 'D', tags: ['Visuel'], props: { Budget: null } });
    expect(nodeValue(d.nodes[0], 'Budget', 'number')).toBeNull();
    expect(nodeValue(d.nodes[0], 'Fait', 'checkbox')).toBe(false);
    expect(nodeValue(d.nodes[0], 'Tags', 'multi_select')).toEqual(['Visuel']);
  });
  it('options nouvelles ajoutées au schéma (couleur suivante)', () => {
    const s = withNewOptions(schema, { Tags: ['Visuel', 'Neuf'], Avancement: 'Need Review' });
    expect(s.tags).toEqual([{ name: 'Visuel', color: 'brown' }, { name: 'Neuf', color: 'green' }]);
    expect(s.props).toBe(schema.props);
  });
  it('opération « values » de l’historique', () => {
    const d = opPatch({ t: 'values', id: 'a', values: { Avancement: 'Revue' } }, new Map())(data());
    expect(d.nodes[0].props?.Avancement).toBe('Revue');
    expect(d.schema?.props[0].options.map((o) => o.name)).toEqual(['Need Review', 'Revue']);
  });
  it('actions sur les propriétés', () => {
    expect(schemaAfter(schema, { t: 'add', name: 'État', type: 'status' }).props.at(-1)?.options).toHaveLength(3);
    expect(schemaAfter(schema, { t: 'hide', name: 'Budget', hidden: true }).props[1].hidden).toBe(true);
    expect(schemaAfter(schema, { t: 'delete', name: 'Budget' }).props.map((p) => p.name)).toEqual(['Avancement', 'Secret', 'Fait']);
    expect(schemaAfter(schema, { t: 'rename', name: 'Budget', to: 'Coût' }).props[1].name).toBe('Coût');
    expect(renamePropValues('Budget', 'Coût')(data()).nodes[0].props).toEqual({ Coût: 3 });
  });
});

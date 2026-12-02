import { describe, expect, it } from 'vitest';
import { isMindmapSchema, type SchemaProperty } from './schema';

const DS = '42a6f18e-4aec-8133-a251-000b48faa842';
const base = (): Record<string, SchemaProperty> => ({
  Nom: { type: 'title' },
  Type: { type: 'select' },
  Cible: { type: 'url' },
  Liens: { type: 'relation', relation: { data_source_id: DS } },
  X: { type: 'number' },
  Y: { type: 'number' },
  Couleur: { type: 'select' },
});

describe('isMindmapSchema', () => {
  it('reconnaît une base Nœuds complète', () => {
    expect(isMindmapSchema(DS, base())).toBe(true);
  });

  it('ignore les tirets dans les ID', () => {
    expect(isMindmapSchema(DS.replace(/-/g, ''), base())).toBe(true);
  });

  it('tolère l’absence de Couleur et Cible', () => {
    const p = base();
    delete p.Couleur;
    delete p.Cible;
    expect(isMindmapSchema(DS, p)).toBe(true);
  });

  it('refuse une relation vers une autre base', () => {
    const p = base();
    p.Liens = { type: 'relation', relation: { data_source_id: '00000000-0000-0000-0000-000000000000' } };
    expect(isMindmapSchema(DS, p)).toBe(false);
  });

  it('refuse une base sans X/Y numériques', () => {
    const p = base();
    p.X = { type: 'rich_text' };
    expect(isMindmapSchema(DS, p)).toBe(false);
    const q = base();
    delete q.Y;
    expect(isMindmapSchema(DS, q)).toBe(false);
  });
});

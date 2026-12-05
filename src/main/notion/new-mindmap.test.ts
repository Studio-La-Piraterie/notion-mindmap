import { describe, expect, it } from 'vitest';
import { cleanMindmapName, linksProperty, mindmapTrashPlan, newNodesProperties, OPEN_LINK_LABEL, openLinkUrl } from './new-mindmap';
import { isMindmapSchema, PROP, type SchemaProperty } from './schema';
import { planStyleSchema } from './style-schema';

const DS = '42a6f18e-4aec-8154-95db-000b101ff9da';

/** Propriétés telles que Notion les renverra une fois la base créée et Liens ajoutée. */
function created(): Record<string, SchemaProperty> {
  return { ...newNodesProperties(), ...linksProperty(DS) } as Record<string, SchemaProperty>;
}

describe('nouvelle mindmap', () => {
  it('la base créée est reconnue comme une mindmap', () => {
    expect(isMindmapSchema(DS, created())).toBe(true);
  });
  it('sans Liens, elle ne l’est pas encore (relation ajoutée dans un second appel)', () => {
    expect(isMindmapSchema(DS, newNodesProperties() as Record<string, SchemaProperty>)).toBe(false);
  });
  it('les styles sont présents dès la création : rien à ajouter au premier changement de style', () => {
    const plan = planStyleSchema(created());
    expect(plan.update).toBeNull();
    expect(plan.conflicts).toEqual([]);
  });
  it('Type propose Page, Raccourci, Texte et Cadre', () => {
    const type = newNodesProperties()[PROP.type] as { select: { options: { name: string }[] } };
    expect(type.select.options.map((o) => o.name)).toEqual(['Page', 'Raccourci', 'Texte', 'Cadre']);
  });
  it('Liens : relation vers la même base, sans propriété inverse', () => {
    expect(linksProperty(DS)[PROP.links]).toEqual({ type: 'relation', relation: { data_source_id: DS, type: 'single_property', single_property: {} } });
  });
  it('lien « Ouvrir dans Mindmap » : ID compact sur le port de l’app', () => {
    expect(openLinkUrl('42A6F18E-4AEC-81FD-A03B-C476614B3AF6')).toBe('http://localhost:47615/open/42a6f18e4aec81fda03bc476614b3af6');
  });
  it('nom : espaces nettoyés, vide ou trop long refusé', () => {
    expect(cleanMindmapName('  Projet   X \n')).toBe('Projet X');
    expect(cleanMindmapName('   ')).toBeNull();
    expect(cleanMindmapName('a'.repeat(201))).toBeNull();
    expect(cleanMindmapName(42)).toBeNull();
  });
});

describe('mindmapTrashPlan', () => {
  const DB = '42a6f18e-4aec-8154-95db-000b101ff9db';
  const link = { id: 'b1', type: 'paragraph', text: OPEN_LINK_LABEL };
  const db = { id: DB.replace(/-/g, ''), type: 'child_database' };
  it('page créée par l’app, rien d’autre dedans : toute la page', () => {
    expect(mindmapTrashPlan('🧠', [link, db], DB)).toEqual({ page: true });
  });
  it('contenu ajouté à la main : seulement le lien et la base', () => {
    expect(mindmapTrashPlan('🧠', [link, { id: 'p', type: 'paragraph', text: 'Mes notes' }, db], DB)).toEqual({ page: false, blocks: ['b1', db.id] });
  });
  it('mindmap ajoutée dans une page existante (autre icône) : la page est gardée', () => {
    expect(mindmapTrashPlan('📁', [link, db], DB)).toEqual({ page: false, blocks: ['b1', db.id] });
    expect(mindmapTrashPlan(null, [link, db], DB)).toEqual({ page: false, blocks: ['b1', db.id] });
  });
  it('base rangée plus bas (colonne…) : retirée par son ID', () => {
    expect(mindmapTrashPlan('🧠', [link, { id: 'c', type: 'column_list' }], DB)).toEqual({ page: false, blocks: ['b1', DB] });
  });
});

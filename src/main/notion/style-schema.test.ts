import { describe, expect, it } from 'vitest';
import { planStyleSchema } from './style-schema';
import type { SchemaProperty } from './schema';

type Opts = { select: { options: { id?: string; name: string; color: string }[] } };

describe('planStyleSchema', () => {
  it("ajoute toutes les propriétés de style (et Description, Tags) à une base de l'étape 0", () => {
    const plan = planStyleSchema({
      Type: { type: 'select', select: { options: [{ id: 't1', name: 'Page', color: 'blue' }, { id: 't2', name: 'Raccourci', color: 'purple' }] } },
      Couleur: { type: 'select', select: { options: [{ id: 'c1', name: 'Défaut', color: 'default' }, { id: 'c2', name: 'Jaune', color: 'yellow' }] } },
    });
    expect(plan.conflicts).toEqual([]);
    expect(Object.keys(plan.update!)).toEqual(['Couleur', 'Forme', 'Type', 'Largeur', 'Hauteur', 'Taille du texte', 'Style des liens', 'Description', 'Tags']);
    // Options existantes gardées avec leur ID, couleurs manquantes ajoutées.
    const colors = (plan.update!.Couleur as Opts).select.options;
    expect(colors.slice(0, 2)).toEqual([
      { id: 'c1', name: 'Défaut', color: 'default' },
      { id: 'c2', name: 'Jaune', color: 'yellow' },
    ]);
    expect(colors).toHaveLength(2 + 8);
    expect(plan.colorOptions.yellow).toBe('Jaune');
    expect(plan.colorOptions.blue).toBe('Bleu');
    expect((plan.update!.Type as Opts).select.options.map((o) => o.name)).toEqual(['Page', 'Raccourci', 'Texte', 'Cadre']);
  });

  it('ne fait rien quand tout existe déjà', () => {
    const first = planStyleSchema({ Type: { type: 'select', select: { options: [] } } });
    expect(planStyleSchema(first.update as Record<string, SchemaProperty>).update).toBeNull();
  });

  it('signale une propriété du même nom avec un autre type', () => {
    const plan = planStyleSchema({ Type: { type: 'select' }, Forme: { type: 'rich_text' }, Largeur: { type: 'formula' } });
    expect(plan.conflicts).toEqual(['Forme', 'Largeur']);
  });

  it('évite un doublon de nom pour une couleur', () => {
    const plan = planStyleSchema({ Type: { type: 'select' }, Couleur: { type: 'select', select: { options: [{ name: 'Bleu', color: 'gray' }] } } });
    expect(plan.colorOptions.gray).toBe('Bleu');
    expect(plan.colorOptions.blue).toBe('Bleu (blue)');
  });
});

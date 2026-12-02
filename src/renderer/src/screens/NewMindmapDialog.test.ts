import { describe, expect, it } from 'vitest';
import { creationSummary } from './NewMindmapDialog';

const page = { kind: 'page' as const, id: 'p', title: 'Client A', icon: null, url: '' };
const base = { kind: 'database' as const, id: 'd', title: 'Projets', icon: null, url: '' };

describe('nouvelle mindmap : ce que l’app va faire', () => {
  it('sous-page', () => {
    expect(creationSummary(' Lancement ', page, false)).toContain('sous-page « Lancement »');
  });
  it('nouvelle ligne d’une base', () => {
    expect(creationSummary('Lancement', base, false)).toContain('ligne « Lancement » à la base « Projets »');
  });
  it('dans la page même : elle prend le titre de la page', () => {
    expect(creationSummary('', page, true)).toContain('à la fin de la page « Client A »');
  });
});

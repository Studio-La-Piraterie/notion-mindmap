import { describe, expect, it } from 'vitest';
import { externalHit } from './ShortcutPicker';

describe('lien collé dans la recherche', () => {
  it('lien web : raccourci vers ce lien', () => {
    expect(externalHit(' https://www.example.com/docs/ ')).toEqual({ id: '', title: 'example.com/docs', icon: '🔗', url: 'https://www.example.com/docs/' });
  });
  it('lien Notion ou texte : pas de lien web (la recherche Notion s’en charge)', () => {
    expect(externalHit('https://www.notion.so/Doc-42a6f18e4aec81edb554e826ad378ba7')).toBeNull();
    expect(externalHit('compte rendu')).toBeNull();
    expect(externalHit('javascript:alert(1)')).toBeNull();
  });
});

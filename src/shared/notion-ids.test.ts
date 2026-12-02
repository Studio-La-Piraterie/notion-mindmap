import { describe, expect, it } from 'vitest';
import { pageAppUrl, parsePageId, toDashedId } from './notion-ids';

const ID = '42a6f18e4aec80e89cecf390f9ad84f1';

describe('parsePageId', () => {
  it.each([
    [ID],
    ['42a6f18e-4aec-80e8-9cec-f390f9ad84f1'],
    [`https://www.notion.so/${ID}`],
    [`https://www.notion.so/Mindmap-${ID}`],
    [`https://www.notion.so/Idee-face-A-${ID}`], // titre finissant par des lettres hexadécimales
    [`https://app.notion.com/p/picolohugo-gamedesign/Mindmap-${ID}?source=copy_link`],
    [`https://app.notion.com/p/Mindmap-${ID}?notionLocale=en-US&clientBuildTarget=client`],
    [`https://www.notion.so/workspace/Une-base-0123456789abcdef0123456789abcdef?p=${ID}&pm=s`],
    [`  ${ID.toUpperCase()}  `],
  ])('extrait l’ID de %s', (input) => {
    expect(parsePageId(input)).toBe(ID);
  });

  it.each([[''], ['Mindmap'], ['https://www.notion.so/'], ['pas un lien 1234']])('refuse %s', (input) => {
    expect(parsePageId(input)).toBeNull();
  });
});

describe('toDashedId / pageAppUrl', () => {
  it('formate les ID', () => {
    expect(toDashedId(ID)).toBe('42a6f18e-4aec-80e8-9cec-f390f9ad84f1');
    expect(pageAppUrl('42a6f18e-4aec-80e8-9cec-f390f9ad84f1')).toBe(`https://app.notion.com/p/${ID}`);
  });
});

import { describe, expect, it } from 'vitest';
import { notionDesktopUrl, pageAppUrl, panelUrl, parsePageId, toDashedId } from './notion-ids';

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

describe('notionDesktopUrl', () => {
  it('convertit les liens de pages Notion vers le protocole notion://', () => {
    expect(notionDesktopUrl(`https://app.notion.com/p/${ID}`)).toBe(`notion://www.notion.so/${ID}`);
    expect(notionDesktopUrl(`https://www.notion.so/Titre-${ID}`)).toBe(`notion://www.notion.so/${ID}`);
    expect(notionDesktopUrl(`https://www.notion.so/espace/Base-${'a'.repeat(32)}?p=${ID}`)).toBe(`notion://www.notion.so/${ID}`);
  });
  it('laisse les autres liens au navigateur', () => {
    expect(notionDesktopUrl(`https://example.com/${ID}`)).toBeNull();
    expect(notionDesktopUrl(`https://evilnotion.so/${ID}`)).toBeNull();
    expect(notionDesktopUrl(`http://www.notion.so/${ID}`)).toBeNull();
    expect(notionDesktopUrl('https://www.notion.so/')).toBeNull();
    expect(notionDesktopUrl('pas un lien')).toBeNull();
  });
});

describe('panelUrl', () => {
  it('ramène les liens de pages Notion à app.notion.com/p/<id>', () => {
    expect(panelUrl(`https://www.notion.so/Titre-${ID}`)).toBe(`https://app.notion.com/p/${ID}`);
    expect(panelUrl(`https://app.notion.com/p/espace/Titre-${ID}?pvs=4`)).toBe(`https://app.notion.com/p/${ID}`);
    expect(panelUrl(`https://example.com/${ID}`)).toBeNull();
    expect(panelUrl('https://app.notion.com/')).toBeNull();
  });
});

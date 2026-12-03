import { describe, expect, it } from 'vitest';
import { cleanPropName, cleanPropValue, formatDay, isAppProp, isEmptyValue, isHiddenProp, missingOptions, nextOptionColor, propDescription, propTypeFromNotion } from './props';

describe('cleanPropValue', () => {
  it('texte : vide → null, trop long refusé', () => {
    expect(cleanPropValue('text', 'Bonjour')).toBe('Bonjour');
    expect(cleanPropValue('text', '  ')).toBeNull();
    expect(cleanPropValue('text', 'x'.repeat(2001))).toBeUndefined();
    expect(cleanPropValue('text', 3)).toBeUndefined();
  });
  it('null selon le type', () => {
    expect(cleanPropValue('checkbox', null)).toBe(false);
    expect(cleanPropValue('multi_select', null)).toEqual([]);
    expect(cleanPropValue('number', null)).toBeNull();
  });
  it('nombre fini seulement', () => {
    expect(cleanPropValue('number', 4.5)).toBe(4.5);
    expect(cleanPropValue('number', Infinity)).toBeUndefined();
    expect(cleanPropValue('number', '4')).toBeUndefined();
  });
  it('date AAAA-MM-JJ', () => {
    expect(cleanPropValue('date', '2026-12-03')).toBe('2026-12-03');
    expect(cleanPropValue('date', '')).toBeNull();
    expect(cleanPropValue('date', '03/12/2026')).toBeUndefined();
  });
  it('URL http(s) ou mailto', () => {
    expect(cleanPropValue('url', ' https://notion.so ')).toBe('https://notion.so');
    expect(cleanPropValue('url', 'mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(cleanPropValue('url', 'javascript:alert(1)')).toBeUndefined();
    expect(cleanPropValue('url', '')).toBeNull();
  });
  it('options : pas de virgule, doublons retirés', () => {
    expect(cleanPropValue('select', 'Visuel')).toBe('Visuel');
    expect(cleanPropValue('status', '')).toBeNull();
    expect(cleanPropValue('select', 'a,b')).toBeUndefined();
    expect(cleanPropValue('multi_select', ['A', ' A', 'B'])).toEqual(['A', 'B']);
    expect(cleanPropValue('multi_select', ['A', ''])).toBeUndefined();
    expect(cleanPropValue('checkbox', 'true')).toBeUndefined();
  });
});

describe('outils', () => {
  it('nom de propriété nettoyé', () => {
    expect(cleanPropName('  Budget   prévu ')).toBe('Budget prévu');
    expect(cleanPropName('   ')).toBeNull();
    expect(cleanPropName('x'.repeat(101))).toBeNull();
  });
  it('marque des propriétés de l’app', () => {
    expect(isAppProp(propDescription(false))).toBe(true);
    expect(isHiddenProp(propDescription(false))).toBe(false);
    expect(isHiddenProp(propDescription(true))).toBe(true);
    expect(isAppProp('Ajoutée à la main')).toBe(false);
    expect(isAppProp(null)).toBe(false);
  });
  it('valeurs vides', () => {
    for (const v of [null, undefined, '', false, []]) expect(isEmptyValue(v)).toBe(true);
    for (const v of [0, true, 'a', ['a']]) expect(isEmptyValue(v)).toBe(false);
  });
  it('options manquantes', () => {
    const def = { options: [{ name: 'A', color: 'blue' as const }] };
    expect(missingOptions(def, ['A', 'B'])).toEqual(['B']);
    expect(missingOptions(def, 'A')).toEqual([]);
    expect(missingOptions(def, null)).toEqual([]);
  });
  it('types Notion, couleurs, dates', () => {
    expect(propTypeFromNotion('rich_text')).toBe('text');
    expect(propTypeFromNotion('people')).toBeNull();
    expect(nextOptionColor([])).toBe('blue');
    expect(formatDay('2026-12-03')).toMatch(/3 déc\.? 2026/);
  });
});

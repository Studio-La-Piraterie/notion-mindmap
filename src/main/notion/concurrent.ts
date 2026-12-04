// Modifications en même temps : juste avant d'écrire, on compare la valeur dans Notion à celle que l'utilisateur
// avait sous les yeux en commençant (`base`).
//  - Multi-sélection (Tags…) : on n'applique que ses ajouts / retraits → les deux modifications sont gardées.
//  - Autres valeurs (nom, texte, nombre, date, sélection…) : la sienne est écrite ; si quelqu'un d'autre avait
//    changé la valeur entre-temps, on le signale (conflit) avec l'autre version, que Ctrl+Z peut remettre.
import type { PropType, PropValue } from '@shared/props';

/** Valeur vide : null, '' et [] se valent. */
const isEmpty = (v: PropValue | undefined) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

export function sameValue(a: PropValue | undefined, b: PropValue | undefined): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');
  return a === b;
}

const list = (v: PropValue | undefined): string[] => (Array.isArray(v) ? v : []);

/** Applique à la valeur actuelle les ajouts et retraits faits par l'utilisateur (de `base` à `mine`). */
export function mergeMulti(current: PropValue | undefined, base: PropValue | undefined, mine: PropValue): string[] {
  const b = new Set(list(base));
  const m = new Set(list(mine));
  const removed = new Set([...b].filter((x) => !m.has(x)));
  const out = list(current).filter((x) => !removed.has(x));
  for (const x of m) if (!b.has(x) && !out.includes(x)) out.push(x);
  return out;
}

/** Valeur à écrire, et la version de l'autre si elle est remplacée (undefined : pas de conflit). */
export function resolveWrite(type: PropType | 'title', current: PropValue | undefined, base: PropValue | undefined, mine: PropValue): { value: PropValue; theirs?: PropValue } {
  if (type === 'multi_select') return { value: mergeMulti(current, base, mine) };
  if (sameValue(current, base) || sameValue(current, mine)) return { value: mine };
  return { value: mine, theirs: current ?? null };
}

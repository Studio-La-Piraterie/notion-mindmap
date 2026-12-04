// Présence : qui a quelle mindmap ouverte, et sur quel nœud. Une base Notion « Qui est connecté » (une ligne par
// poste où l'app tourne) que chaque app met à jour régulièrement ; les lignes trop anciennes sont ignorées.
import { isColor, type ColorName } from '@shared/styles';
import type { PresencePerson } from '@shared/types';

export const PRESENCE_DB_TITLE = 'Mindmap · Qui est connecté';
export const PRESENCE_ICON = '👥';
export const PRESENCE_DESCRIPTION = 'Tenue à jour par l’app Mindmap pour montrer qui est connecté. Ne pas modifier.';

/** Une app se signale toutes les 30 s ; au-delà de 75 s sans signe, la personne n'est plus affichée. */
export const BEAT_MS = 30_000;
export const STALE_MS = 75_000;
/** Lecture des autres, fenêtre visible. */
export const READ_MS = 15_000;
/** Écart minimal entre deux écritures (changement de nœud sélectionné). */
export const MIN_GAP_MS = 4_000;

export const P = { name: 'Nom', session: 'Session', mindmap: 'Mindmap', node: 'Nœud', color: 'Couleur', seen: 'Vu' } as const;

/** Propriétés de la base (à la création). */
export function presenceProperties() {
  return {
    [P.name]: { title: {} },
    [P.session]: { rich_text: {} },
    [P.mindmap]: { rich_text: {} },
    [P.node]: { rich_text: {} },
    [P.color]: { rich_text: {} },
    [P.seen]: { number: { format: 'number' } },
  };
}

/** Reconnaît la base de présence à ses propriétés. */
export function isPresenceSchema(props: Record<string, { type?: string }>): boolean {
  return (
    props[P.name]?.type === 'title' &&
    props[P.session]?.type === 'rich_text' &&
    props[P.mindmap]?.type === 'rich_text' &&
    props[P.node]?.type === 'rich_text' &&
    props[P.color]?.type === 'rich_text' &&
    props[P.seen]?.type === 'number'
  );
}

/** Identifiant sans tirets ni majuscules (Notion renvoie l'un ou l'autre). */
export const plainId = (id: string) => id.replace(/-/g, '').toLowerCase();

const rich = (content: string) => ({ rich_text: content ? [{ type: 'text', text: { content: content.slice(0, 200) } }] : [] });

export type PresenceBeat = { session: string; name: string; color: ColorName; mindmap: string | null; node: string | null; at: number };

/** Valeurs de la ligne d'un poste. `mindmap` null = l'app n'a plus de mindmap ouverte. */
export function presenceRow(b: PresenceBeat) {
  return {
    [P.name]: { title: [{ type: 'text', text: { content: b.name.slice(0, 100) || 'Sans nom' } }] },
    [P.session]: rich(b.session),
    [P.mindmap]: rich(b.mindmap ? plainId(b.mindmap) : ''),
    [P.node]: rich(b.node ? plainId(b.node) : ''),
    [P.color]: rich(b.color),
    [P.seen]: { number: b.at },
  };
}

/** Filtre : les lignes de cette mindmap qui ont donné signe de vie récemment. */
export function presenceFilter(mindmap: string, now: number) {
  return {
    and: [
      { property: P.mindmap, rich_text: { equals: plainId(mindmap) } },
      { property: P.seen, number: { greater_than: now - STALE_MS } },
    ],
  };
}

type RawRow = { properties: Record<string, { type: string; title?: { plain_text: string }[]; rich_text?: { plain_text: string }[]; number?: number | null }> };

const textOf = (p: RawRow['properties'][string] | undefined) => (p?.title ?? p?.rich_text ?? []).map((t) => t.plain_text).join('');

/** Personnes présentes sur une mindmap (sans soi-même), une par poste, les plus récentes d'abord. */
export function peopleFrom(rows: RawRow[], me: string, now: number): PresencePerson[] {
  const bySession = new Map<string, PresencePerson & { at: number }>();
  for (const r of rows) {
    const session = textOf(r.properties[P.session]);
    const at = r.properties[P.seen]?.number ?? 0;
    if (!session || session === me || now - at > STALE_MS) continue;
    const prev = bySession.get(session);
    if (prev && prev.at >= at) continue;
    const color = textOf(r.properties[P.color]);
    const node = textOf(r.properties[P.node]);
    bySession.set(session, { session, name: textOf(r.properties[P.name]) || 'Sans nom', color: isColor(color) ? color : 'gray', nodeId: node || null, at });
  }
  return [...bySession.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(({ at: _at, ...p }) => p);
}

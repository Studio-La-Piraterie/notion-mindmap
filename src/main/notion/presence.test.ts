import { describe, expect, it } from 'vitest';
import { isPresenceSchema, P, peopleFrom, presenceFilter, presenceProperties, presenceRow, STALE_MS } from './presence';

const now = 1_800_000_000_000;

/** Ligne telle que la renvoie Notion, à partir de ce que l'app écrit. */
function row(session: string, name: string, at: number, extra: { mindmap?: string; node?: string | null; color?: string } = {}) {
  const props = presenceRow({ session, name, color: 'blue', mindmap: extra.mindmap ?? 'ds-1', node: extra.node ?? null, at }) as Record<string, unknown>;
  const asText = (v: { rich_text?: { text: { content: string } }[]; title?: { text: { content: string } }[] }) =>
    (v.rich_text ?? v.title ?? []).map((t) => ({ plain_text: t.text.content }));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    const val = v as { title?: never; rich_text?: never; number?: number };
    if (k === P.seen) out[k] = { type: 'number', number: val.number };
    else if (k === P.name) out[k] = { type: 'title', title: asText(val) };
    else out[k] = { type: 'rich_text', rich_text: asText(val) };
  }
  if (extra.color) out[P.color] = { type: 'rich_text', rich_text: [{ plain_text: extra.color }] };
  return { properties: out } as never;
}

describe('qui est connecté', () => {
  it('la base créée par l’app est reconnue', () => {
    const props = Object.fromEntries(Object.entries(presenceProperties()).map(([k, v]) => [k, { type: Object.keys(v)[0] }]));
    expect(isPresenceSchema(props)).toBe(true);
    expect(isPresenceSchema({ ...props, [P.seen]: { type: 'rich_text' } })).toBe(false);
  });

  it('ids sans tirets dans la ligne et le filtre', () => {
    const r = presenceRow({ session: 's', name: 'Léa', color: 'red', mindmap: 'AB-CD', node: '12-34', at: now }) as unknown as Record<string, { rich_text: { text: { content: string } }[] }>;
    expect(r[P.mindmap].rich_text[0].text.content).toBe('abcd');
    expect(r[P.node].rich_text[0].text.content).toBe('1234');
    expect(JSON.stringify(presenceFilter('AB-CD', now))).toContain('"equals":"abcd"');
    expect(JSON.stringify(presenceFilter('AB-CD', now))).toContain(`"greater_than":${now - STALE_MS}`);
  });

  it('sans soi-même, sans les absents, une personne par poste (la plus récente), triées par nom', () => {
    const people = peopleFrom(
      [
        row('me', 'Moi', now),
        row('s2', 'Zoé', now - 1000, { node: 'n-1' }),
        row('s3', 'Ali', now - 2000),
        row('s3', 'Ali (ancien)', now - 9000),
        row('s4', 'Parti', now - STALE_MS - 1),
        row('s5', 'Couleur inconnue', now, { color: 'fuchsia' }),
      ],
      'me',
      now,
    );
    expect(people.map((p) => p.name)).toEqual(['Ali', 'Couleur inconnue', 'Zoé']);
    expect(people.find((p) => p.name === 'Zoé')?.nodeId).toBe('n1');
    expect(people.find((p) => p.name === 'Couleur inconnue')?.color).toBe('gray');
  });
});

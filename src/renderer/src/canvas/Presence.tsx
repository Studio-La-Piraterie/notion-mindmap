// Qui est connecté : pastilles dans la barre du canva, et contour de couleur sur le nœud que chacun a sélectionné.
import { createContext } from 'react';
import type { PresencePerson, PresenceState } from '@shared/types';
import { PALETTE } from './palette';

/** Identifiant sans tirets (forme écrite dans la base « Qui est connecté »). */
export const plainId = (id: string) => id.replace(/-/g, '').toLowerCase();

/** Personnes par nœud sélectionné (clé : id sans tirets). */
export const PresenceContext = createContext<ReadonlyMap<string, PresencePerson[]>>(new Map());

export function viewersByNode(people: PresencePerson[]): Map<string, PresencePerson[]> {
  const map = new Map<string, PresencePerson[]>();
  for (const p of people) if (p.nodeId) map.set(p.nodeId, [...(map.get(p.nodeId) ?? []), p]);
  return map;
}

export const personColor = (p: PresencePerson) => PALETTE[p.color].stroke;

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[1]][0]];
  return letters.join('').toUpperCase();
}

type BarProps = {
  state: PresenceState | null;
  /** Nom du nœud (id sans tirets), null s'il n'est pas sur le canva. */
  nodeName: (plain: string) => string | null;
  /** Centre la vue sur le nœud de la personne. */
  onLocate: (plain: string) => void;
};

export function PresenceBar({ state, nodeName, onLocate }: BarProps) {
  if (!state) return null;
  if (state.status === 'no_root')
    return (
      <span className="presence-off muted" title="Définis la page racine dans Réglages : l’app y crée la base « Qui est connecté ».">
        👥 ?
      </span>
    );
  if (state.status === 'error')
    return (
      <span className="presence-off muted" title={`Qui est connecté : ${state.message}`}>
        👥 !
      </span>
    );
  if (!state.people.length) return null;
  return (
    <span className="presence-bar" aria-label="Personnes sur cette mindmap">
      {state.people.map((p) => {
        const where = p.nodeId ? nodeName(p.nodeId) : null;
        return (
          <button
            key={p.session}
            type="button"
            className="presence-avatar"
            style={{ background: personColor(p) }}
            title={where !== null ? `${p.name} — sur « ${where || 'Sans titre'} » (clic : y aller)` : `${p.name} — sur cette mindmap`}
            onClick={() => where !== null && p.nodeId && onLocate(p.nodeId)}
          >
            {initials(p.name)}
          </button>
        );
      })}
    </span>
  );
}

// Panneau « Propriétés » d'un nœud Page (comme en haut d'une page Notion) : Description, Tags et propriétés
// ajoutées depuis l'app ; modifier les valeurs, ajouter / renommer / masquer / supprimer une propriété.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { MindmapNode } from '@shared/types';
import {
  cleanPropName,
  cleanPropValue,
  DESCRIPTION,
  MAX_TEXT,
  PROP_TYPE_ICONS,
  PROP_TYPE_LABELS,
  PROP_TYPES,
  TAGS,
  type MindmapSchema,
  type PropDef,
  type PropOption,
  type PropType,
  type PropValue,
} from '@shared/props';
import { chipBackground, nodeValue, type PropAction } from './card';

export type PropsPanelActions = {
  /** Nouvelles valeurs (par nom de propriété), déjà vérifiées. */
  setValues(values: Record<string, PropValue>): void;
  propAction(action: PropAction): void;
  close(): void;
};

/** Ferme un menu au clic ailleurs. */
function useOutside(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open, onClose]);
  return ref;
}

/** Menu déroulant sous le bouton Propriétés de la barre du nœud. */
export function PropsPanel({ node, schema, actions }: { node: MindmapNode; schema: MindmapSchema; actions: PropsPanelActions }) {
  const set = (name: string) => (v: PropValue) => actions.setValues({ [name]: v });
  const ref = useRef<HTMLDivElement>(null);
  // Le menu s'arrête au bas de la fenêtre (il défile au-delà).
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (el) el.style.maxHeight = `${Math.max(180, window.innerHeight - el.getBoundingClientRect().top - 12)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <div
      ref={ref}
      className="props-panel tb-props nodrag nopan nowheel nokey"
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="pp-head">
        <span className="pp-title" title={node.name}>
          {node.icon && <span>{node.icon} </span>}
          {node.name || 'Sans titre'}
        </span>
        <button type="button" className="pp-close" title="Fermer (Échap)" onClick={actions.close}>
          ×
        </button>
      </div>
      <Row icon="≡" name={DESCRIPTION}>
        <TextValue multiline value={nodeValue(node, DESCRIPTION, 'text') as string | null} onCommit={set(DESCRIPTION)} />
      </Row>
      <Row icon="☰" name={TAGS}>
        <OptionsValue multi options={schema.tags} value={nodeValue(node, TAGS, 'multi_select')} onCommit={set(TAGS)} />
      </Row>
      {schema.props.map((def) => (
        <PropRow key={def.name} def={def} schema={schema} value={nodeValue(node, def.name, def.type)} onCommit={set(def.name)} onAction={actions.propAction} />
      ))}
      <AddProperty schema={schema} onAdd={(name, type) => actions.propAction({ t: 'add', name, type })} />
    </div>
  );
}

function Row(props: { icon: string; name: ReactNode; children: ReactNode; menu?: ReactNode; muted?: boolean; below?: ReactNode }) {
  return (
    <div className={`pp-row${props.muted ? ' muted-row' : ''}`}>
      <div className="pp-name">
        <span className="pp-icon">{props.icon}</span>
        <span className="pp-label">{props.name}</span>
        {props.menu}
      </div>
      <div className="pp-value">{props.children}</div>
      {props.below && <div className="pp-below">{props.below}</div>}
    </div>
  );
}

function PropRow(props: { def: PropDef; schema: MindmapSchema; value: PropValue; onCommit: (v: PropValue) => void; onAction: (a: PropAction) => void }) {
  const { def, schema, value, onCommit, onAction } = props;
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const close = useCallback(() => setMenuOpen(false), []);
  const ref = useOutside(menuOpen, close);
  const pick = (f: () => void) => () => {
    setMenuOpen(false);
    f();
  };
  const name = renaming ? (
    <RenameInput
      initial={def.name}
      taken={(n) => n !== def.name && [DESCRIPTION, TAGS, ...schema.props.map((p) => p.name)].some((x) => x.toLowerCase() === n.toLowerCase())}
      onDone={(to) => {
        setRenaming(false);
        if (to && to !== def.name) onAction({ t: 'rename', name: def.name, to });
      }}
    />
  ) : (
    <span title={def.hidden ? `${def.name} (masquée sur le canva)` : def.name}>{def.name}</span>
  );
  const menuButton = !renaming && (
    <span className="pp-menu-wrap">
      {def.hidden && (
        <span className="pp-hidden" title="Masquée sur le canva">
          ◌
        </span>
      )}
      <button type="button" className="pp-more" title="Options de la propriété" onClick={() => setMenuOpen((o) => !o)}>
        ⋯
      </button>
    </span>
  );
  const menu = menuOpen && (
    <div className="pp-menu" ref={ref}>
      <button type="button" onClick={pick(() => onAction({ t: 'hide', name: def.name, hidden: !def.hidden }))}>
        {def.hidden ? 'Afficher sur le canva' : 'Masquer sur le canva'}
      </button>
      <button type="button" onClick={pick(() => setRenaming(true))}>
        Renommer
      </button>
      <button
        type="button"
        className="danger"
        onClick={pick(() => {
          if (window.confirm(`Supprimer la propriété « ${def.name} » ?

Ses valeurs sont effacées sur tous les nœuds de la mindmap (Notion la garde quelque temps dans les propriétés supprimées de la base).`))
            onAction({ t: 'delete', name: def.name });
        })}
      >
        Supprimer la propriété
      </button>
    </div>
  );
  return (
    <Row icon={PROP_TYPE_ICONS[def.type]} name={name} muted={def.hidden} menu={menuButton} below={menu}>
      <ValueEditor def={def} value={value} onCommit={onCommit} />
    </Row>
  );
}

function RenameInput({ initial, taken, onDone }: { initial: string; taken: (n: string) => boolean; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(initial);
  const clean = cleanPropName(v);
  const bad = !clean || taken(clean);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      className={`pp-input${bad ? ' bad' : ''}`}
      autoFocus
      value={v}
      maxLength={100}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(bad ? null : clean);
        else if (e.key === 'Escape') finish(null);
      }}
      onBlur={() => finish(bad ? null : clean)}
    />
  );
}

function ValueEditor({ def, value, onCommit }: { def: PropDef; value: PropValue; onCommit: (v: PropValue) => void }) {
  switch (def.type) {
    case 'text':
      return <TextValue value={value as string | null} onCommit={onCommit} />;
    case 'url':
      return <TextValue value={value as string | null} onCommit={onCommit} check={(s) => cleanPropValue('url', s)} placeholder="https://…" link />;
    case 'number':
      return <NumberValue value={value as number | null} onCommit={onCommit} />;
    case 'checkbox':
      return <input type="checkbox" className="pp-check" checked={value === true} onChange={(e) => onCommit(e.target.checked)} />;
    case 'date':
      return (
        <input
          type="date"
          className="pp-input"
          value={typeof value === 'string' ? value.slice(0, 10) : ''}
          onChange={(e) => {
            const v = cleanPropValue('date', e.target.value);
            if (v !== undefined) onCommit(v);
          }}
        />
      );
    case 'select':
    case 'status':
    case 'multi_select':
      return <OptionsValue multi={def.type === 'multi_select'} options={def.options} value={value} onCommit={onCommit} />;
  }
}

/** Texte modifiable sur place : validé en quittant le champ ou avec Entrée, Échap annule. */
function TextValue(props: {
  value: string | null;
  onCommit: (v: PropValue) => void;
  multiline?: boolean;
  placeholder?: string;
  /** Vérifie / nettoie la saisie ; undefined = refusée. */
  check?: (s: string) => PropValue | undefined;
  link?: boolean;
}) {
  const { value, onCommit, multiline, check } = props;
  const [draft, setDraft] = useState(value ?? '');
  const [focused, setFocused] = useState(false);
  const cancelled = useRef(false);
  useEffect(() => {
    if (!focused) setDraft(value ?? '');
  }, [value, focused]);
  const parsed = check ? check(draft) : cleanPropValue('text', draft);
  const bad = parsed === undefined;
  const commit = () => {
    if (!bad && (parsed ?? null) !== (value ?? null)) onCommit(parsed ?? null);
    else if (bad) setDraft(value ?? '');
  };
  const common = {
    className: `pp-input${bad ? ' bad' : ''}`,
    value: draft,
    placeholder: props.placeholder ?? 'Vide',
    maxLength: MAX_TEXT,
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      if (cancelled.current) {
        cancelled.current = false;
        setDraft(value ?? '');
      } else commit();
    },
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        cancelled.current = true;
        e.currentTarget.blur();
      } else if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
        e.preventDefault();
        e.currentTarget.blur();
      }
    },
  };
  return (
    <div className="pp-text">
      {multiline ? <AutoTextarea {...common} /> : <input {...common} />}
      {props.link && value && !focused && (
        <button type="button" className="pp-open" title={`Ouvrir ${value}`} onClick={() => window.api.openExternal(value)}>
          ↗
        </button>
      )}
    </div>
  );
}

/** Zone de texte qui s'agrandit avec son contenu. */
function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

function NumberValue({ value, onCommit }: { value: number | null; onCommit: (v: PropValue) => void }) {
  const parse = (s: string): PropValue | undefined => {
    const t = s.replace(/\s/g, '').replace(',', '.');
    if (t === '') return null;
    return /^-?\d+(\.\d+)?$/.test(t) ? cleanPropValue('number', Number(t)) : undefined;
  };
  return <TextValue value={value === null ? null : String(value).replace('.', ',')} onCommit={onCommit} check={parse} />;
}

function Chip({ option, onRemove }: { option: PropOption; onRemove?: () => void }) {
  return (
    <span className="chip" style={{ background: chipBackground(option.color) }}>
      <span className="chip-label">{option.name}</span>
      {onRemove && (
        <button
          type="button"
          className="chip-x"
          title="Retirer"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ×
        </button>
      )}
    </span>
  );
}

const optionNameOk = (s: string) => s.trim() !== '' && s.length <= 100 && !s.includes(',');

/** Sélection, statut, multi-sélection : pastilles + liste déroulante avec recherche et création (comme Notion). */
function OptionsValue({ options, value, multi, onCommit }: { options: PropOption[]; value: PropValue; multi?: boolean; onCommit: (v: PropValue) => void }) {
  const chosen: string[] = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useOutside(open, () => setOpen(false));
  const opt = (name: string): PropOption => options.find((o) => o.name === name) ?? { name, color: 'default' };
  const q = query.trim();
  const matches = options.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()));
  const exact = options.find((o) => o.name.toLowerCase() === q.toLowerCase());
  const toggle = (name: string) => {
    if (multi) onCommit(chosen.includes(name) ? chosen.filter((c) => c !== name) : [...chosen, name]);
    else {
      onCommit(chosen[0] === name ? null : name);
      setOpen(false);
    }
    setQuery('');
  };
  return (
    <div className="pp-options" ref={ref}>
      <div className="pp-chips" role="button" tabIndex={0} onClick={() => setOpen(true)} onKeyDown={(e) => e.key === 'Enter' && setOpen(true)}>
        {chosen.length ? chosen.map((c) => <Chip key={c} option={opt(c)} onRemove={() => (multi ? onCommit(chosen.filter((x) => x !== c)) : onCommit(null))} />) : <span className="pp-empty">Vide</span>}
      </div>
      {open && (
        <div className="pp-dropdown">
          <input
            className="pp-input"
            autoFocus
            placeholder={multi ? 'Chercher ou créer des options' : 'Chercher ou créer une option'}
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              // Entrée : l'option du même nom, sinon la première qui correspond, sinon une nouvelle (comme Notion).
              else if (e.key === 'Enter' && q) {
                const pick = exact?.name ?? matches[0]?.name ?? (optionNameOk(q) ? q : null);
                if (pick) toggle(pick);
              }
            }}
          />
          <div className="pp-option-list">
            {matches.map((o) => (
              <button type="button" key={o.name} className={`pp-option${chosen.includes(o.name) ? ' on' : ''}`} onClick={() => toggle(o.name)}>
                <Chip option={o} />
                {chosen.includes(o.name) && <span className="pp-tick">✓</span>}
              </button>
            ))}
            {q && !exact && (
              <button type="button" className="pp-option" disabled={!optionNameOk(q)} onClick={() => toggle(q)}>
                {optionNameOk(q) ? (
                  <>
                    Créer <Chip option={{ name: q, color: 'default' }} />
                  </>
                ) : (
                  <span className="muted">Pas de virgule dans une option</span>
                )}
              </button>
            )}
            {!q && !options.length && <span className="pp-empty">Tape un nom pour créer une option</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/** « + Ajouter une propriété » : un nom et un type (ceux de Notion, sauf Personne). */
function AddProperty({ schema, onAdd }: { schema: MindmapSchema; onAdd: (name: string, type: PropType) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const ref = useOutside(open, () => setOpen(false));
  const taken = (n: string) => [DESCRIPTION, TAGS, ...schema.props.map((p) => p.name)].some((x) => x.toLowerCase() === n.toLowerCase());
  /** Nom saisi, ou le nom du type (« Statut 2 » s'il est pris). */
  const nameFor = (type: PropType) => {
    const typed = cleanPropName(name);
    if (typed) return taken(typed) ? null : typed;
    const base = PROP_TYPE_LABELS[type];
    for (let i = 1; ; i++) {
      const n = i === 1 ? base : `${base} ${i}`;
      if (!taken(n)) return n;
    }
  };
  const typedTaken = !!cleanPropName(name) && taken(cleanPropName(name)!);
  const add = (type: PropType) => {
    const n = nameFor(type);
    if (!n) return;
    onAdd(n, type);
    setName('');
    setOpen(false);
  };
  if (!open)
    return (
      <button type="button" className="pp-add" onClick={() => setOpen(true)}>
        + Ajouter une propriété
      </button>
    );
  return (
    <div className="pp-new" ref={ref}>
      <input
        className={`pp-input${typedTaken ? ' bad' : ''}`}
        autoFocus
        placeholder="Nom de la propriété"
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          else if (e.key === 'Enter') add('text');
        }}
      />
      {typedTaken && <div className="pp-error">Une propriété porte déjà ce nom.</div>}
      <div className="pp-types">
        {PROP_TYPES.map((t) => (
          <button type="button" key={t} onClick={() => add(t)} disabled={typedTaken}>
            <span className="pp-icon">{PROP_TYPE_ICONS[t]}</span> {PROP_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

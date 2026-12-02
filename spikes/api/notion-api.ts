// Spike 3 — API Notion : page conteneur + base inline « Nœuds » avec relation vers elle-même.
// Lancer depuis spikes/ : npm run api   (lit NOTION_TOKEN et NOTION_ROOT_PAGE depuis l'environnement ou spikes/.env)
// Le token n'est jamais affiché.
import { Client, APIResponseError, isFullPage, isFullDatabase } from '@notionhq/client';
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(__dirname, '..', '..', '.env');
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

const token = process.env.NOTION_TOKEN?.trim();
const rootRaw = process.env.NOTION_ROOT_PAGE?.trim();
if (!token || !rootRaw) {
  console.error(`✖ NOTION_TOKEN et NOTION_ROOT_PAGE doivent être définis (dans ${envPath} ou l'environnement).`);
  process.exit(1);
}
const rootId = (rootRaw.replace(/-/g, '').match(/[0-9a-f]{32}(?=[^0-9a-f]*$)/i) ?? [])[0];
if (!rootId) { console.error('✖ NOTION_ROOT_PAGE ne contient pas d\'ID de page (32 caractères hexadécimaux).'); process.exit(1); }

const notion = new Client({ auth: token });
const findings: string[] = [];
const note = (s: string) => { findings.push(s); console.log('  • ' + s); };
const step = (s: string) => console.log(`\n▶ ${s}`);
const t0 = Date.now();
const text = (content: string, url?: string) => ({ type: 'text' as const, text: { content, link: url ? { url } : null } });
const errMsg = (e: unknown) => (e instanceof APIResponseError ? `${e.code} — ${e.message}` : String(e));

async function main() {
  step('Vérification du token et de la page racine');
  const me = await notion.users.me({});
  note(`Intégration : ${me.name ?? me.id} (API ${'2025-09-03 (défaut du client)'})`);
  try {
    const root = await notion.pages.retrieve({ page_id: rootId! });
    note(`Page racine accessible : ${isFullPage(root) ? root.url : root.id}`);
  } catch (e) {
    console.error(`✖ Page racine inaccessible (${errMsg(e)}).\n  → Dans Notion, ouvre la page racine, menu ••• → Connexions → ajoute l'intégration.`);
    process.exit(1);
  }

  step('Création de la page conteneur');
  const stamp = new Date().toLocaleString('fr-FR');
  const container = await notion.pages.create({
    parent: { page_id: rootId! },
    icon: { type: 'emoji', emoji: '🧠' },
    properties: { title: { title: [text(`Mindmap — spike ${stamp}`)] } },
  });
  const cid = container.id.replace(/-/g, '');
  note(`Conteneur créé : ${isFullPage(container) ? container.url : container.id}`);

  step('Test : lien mindmap:// écrit par l\'API');
  const deepLink = `mindmap://open/${cid}`;
  try {
    await notion.blocks.children.append({
      block_id: container.id,
      children: [{ type: 'paragraph', paragraph: { rich_text: [text('🔗 Ouvrir dans Mindmap', deepLink)] } }],
    });
    note(`API : lien texte vers ${deepLink} ACCEPTÉ`);
  } catch (e) {
    note(`API : lien texte vers mindmap:// REFUSÉ (${errMsg(e)})`);
  }
  const planB = `http://localhost:47615/open/${cid}`;
  await notion.blocks.children.append({
    block_id: container.id,
    children: [{ type: 'paragraph', paragraph: { rich_text: [text('🔗 Ouvrir dans Mindmap (plan B localhost)', planB)] } }],
  });
  note(`API : lien plan B ${planB} ajouté`);

  step('Création de la base inline « Nœuds »');
  const db = await notion.databases.create({
    parent: { type: 'page_id', page_id: container.id },
    is_inline: true,
    title: [text('Nœuds')],
    initial_data_source: {
      properties: {
        Nom: { type: 'title', title: {} },
        Type: { type: 'select', select: { options: [{ name: 'Page', color: 'blue' }, { name: 'Raccourci', color: 'purple' }] } },
        Cible: { type: 'url', url: {} },
        X: { type: 'number', number: { format: 'number' } },
        Y: { type: 'number', number: { format: 'number' } },
        Couleur: { type: 'select', select: { options: [{ name: 'Défaut', color: 'default' }, { name: 'Jaune', color: 'yellow' }, { name: 'Vert', color: 'green' }] } },
      },
    },
  });
  if (!isFullDatabase(db)) throw new Error('Réponse base partielle');
  const dsId = db.data_sources[0].id;
  note(`Base créée (inline=${db.is_inline}), data source ${dsId}`);

  step('Ajout de la relation « Liens » vers la même base (single_property)');
  try {
    await notion.dataSources.update({
      data_source_id: dsId,
      properties: { Liens: { type: 'relation', relation: { data_source_id: dsId, type: 'single_property', single_property: {} } } },
    });
    note('Relation réflexive single_property : OK');
  } catch (e) {
    note(`Relation réflexive : ÉCHEC (${errMsg(e)})`);
    throw e;
  }

  step('Création des nœuds');
  const parent = { type: 'data_source_id' as const, data_source_id: dsId };
  const node = (nom: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    notion.pages.create({
      parent,
      properties: {
        Nom: { title: [text(nom)] },
        Type: { select: { name: 'Page' } },
        X: { number: x },
        Y: { number: y },
        ...extra,
      } as never,
    });
  const a = await node('Idée A', 320, -120, { Couleur: { select: { name: 'Jaune' } } });
  const b = await node('Idée B', 320, 120);
  const racine = await node('Racine', 0, 0, { Liens: { relation: [{ id: a.id }, { id: b.id }] } });
  const raccourci = await node('Raccourci → page racine', 640, 0, {
    Type: { select: { name: 'Raccourci' } },
    Cible: { url: `https://www.notion.so/${rootId}` },
  });
  // Relation modifiée après coup (l'app le fera en reliant deux nœuds existants)
  await notion.pages.update({ page_id: a.id, properties: { Liens: { relation: [{ id: raccourci.id }] } } as never });
  note('4 nœuds créés (Racine → A, B ; A → Raccourci)');

  step('Relecture');
  const byId = new Map<string, string>();
  const dump = async (label: string) => {
    const res = await notion.dataSources.query({ data_source_id: dsId });
    const rows = res.results.filter(isFullPage);
    for (const p of rows) {
      const pr = p.properties as Record<string, any>;
      byId.set(p.id, pr.Nom.title.map((t: any) => t.plain_text).join(''));
    }
    console.log(`  ${label} (${rows.length} lignes)`);
    for (const p of rows) {
      const pr = p.properties as Record<string, any>;
      const liens = (pr.Liens?.relation ?? []).map((r: { id: string }) => byId.get(r.id) ?? r.id);
      console.log(`   - ${byId.get(p.id)} [${pr.Type.select?.name}] x=${pr.X.number} y=${pr.Y.number}` +
        `${pr.Couleur.select ? ' couleur=' + pr.Couleur.select.name : ''}${pr.Cible.url ? ' cible=' + pr.Cible.url : ''}` +
        ` liens=[${liens.join(', ')}]${pr.Liens?.has_more ? ' (has_more)' : ''}`);
    }
    return rows;
  };
  const rows = await dump('État initial');
  const r = rows.find((p) => p.id === racine.id)!;
  const rl = ((r.properties as any).Liens.relation as { id: string }[]).map((x) => x.id);
  note(`Relecture Racine.Liens = [${rl.map((id) => byId.get(id)).join(', ')}] ${rl.length === 2 ? 'OK' : 'INATTENDU'}`);
  const bRow = rows.find((p) => p.id === b.id)!;
  note(`Pas de propriété inverse sur B (single_property) : ${Object.keys(bRow.properties).filter((k) => k !== 'Liens' && (bRow.properties as any)[k].type === 'relation').length === 0 ? 'OK' : 'NON'}`);

  step('Corbeille : mettre B à la corbeille puis le restaurer');
  await notion.pages.update({ page_id: b.id, in_trash: true });
  const afterTrash = await dump('Après mise à la corbeille de B');
  const rAfter = afterTrash.find((p) => p.id === racine.id)!;
  const stillLinked = ((rAfter.properties as any).Liens.relation as { id: string }[]).some((x) => x.id === b.id);
  note(`B absent de la requête après corbeille : ${!afterTrash.some((p) => p.id === b.id)} ; Racine.Liens contient encore B : ${stillLinked}`);
  await notion.pages.update({ page_id: b.id, in_trash: false });
  const afterRestore = await dump('Après restauration de B');
  const rRest = afterRestore.find((p) => p.id === racine.id)!;
  note(`Après restauration, Racine.Liens contient B : ${((rRest.properties as any).Liens.relation as { id: string }[]).some((x) => x.id === b.id)}`);

  step('Résumé');
  note(`Durée totale : ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const out = path.resolve(__dirname, '..', '..', 'api-last-run.log');
  fs.writeFileSync(out, findings.join('\n') + '\n');
  console.log(`\nConstats écrits dans ${out}`);
  console.log(`Ouvre la page conteneur dans Notion pour voir le résultat : ${isFullPage(container) ? container.url : container.id}`);
}

main().catch((e) => { console.error('\n✖ Échec :', errMsg(e)); process.exit(1); });

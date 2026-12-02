// Test d'intégration contre le vrai Notion : ignoré sauf si NOTION_TOKEN est défini dans l'environnement.
// Exemple (PowerShell) : $env:NOTION_TOKEN = '…'; npm test
import { describe, expect, it } from 'vitest';
import { NotionService } from './service';

const token = process.env.NOTION_TOKEN;

describe.skipIf(!token)('NotionService (intégration)', () => {
  it('identifie la connexion et liste les mindmaps', async () => {
    const notion = new NotionService(token!);
    expect(await notion.whoAmI()).toBeTruthy();
    const maps = await notion.listMindmaps();
    console.log(maps.map((m) => `${m.icon ?? ''} ${m.title} (${m.dataSourceId})`).join('\n'));
    for (const m of maps) {
      expect(m.pageId).toMatch(/^[0-9a-f-]{36}$/);
      expect(m.dataSourceId).toMatch(/^[0-9a-f-]{36}$/);
      expect(m.url).toMatch(/^https:\/\/app\.notion\.com\/p\/[0-9a-f]{32}$/);
    }
    if (maps.length === 0) return;
    const data = await notion.loadMindmap(maps[0].dataSourceId);
    const names = new Map(data.nodes.map((n) => [n.id, n.name]));
    console.log(
      data.nodes
        .map((n) => `- ${n.name} [${n.kind}] (${n.x}, ${n.y}) ${n.color ?? ''} → ${n.links.map((l) => names.get(l) ?? l).join(', ')}`)
        .join('\n'),
    );
    expect(data.nodes.length).toBeGreaterThan(0);
  }, 60_000);
});

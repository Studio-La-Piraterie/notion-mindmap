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
  }, 60_000);
});

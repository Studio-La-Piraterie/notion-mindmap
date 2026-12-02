// Ouverture des liens hors de l'app : les pages Notion vont dans l'app de bureau Notion
// (si elle est installée), les autres liens web dans le navigateur.
import { app, shell } from 'electron';
import { notionDesktopUrl } from '@shared/notion-ids';

export async function openLink(url: unknown): Promise<void> {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
  const desktop = notionDesktopUrl(url);
  if (desktop && app.getApplicationNameForProtocol('notion://')) {
    await shell.openExternal(desktop);
    return;
  }
  await shell.openExternal(url);
}

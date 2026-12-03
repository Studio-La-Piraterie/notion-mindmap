// Erreurs de Notion (ou du réseau) traduites en messages que l'utilisateur peut comprendre et corriger.
import { APIErrorCode, APIResponseError, ClientErrorCode, isNotionClientError, UnknownHTTPResponseError } from '@notionhq/client';
import type { AppError } from '@shared/types';
import { NOT_SHARED } from '@shared/help';

const BUSY = 'Notion est surchargé ou indisponible pour le moment.';
const TIMEOUT = 'Notion ne répond pas (délai dépassé).';
const IN_TRASH = 'Cette page est dans la corbeille de Notion : restaure-la depuis Notion pour la modifier.';

export function toAppError(e: unknown): AppError {
  if (APIResponseError.isAPIResponseError(e)) {
    switch (e.code) {
      case APIErrorCode.Unauthorized:
        return { code: 'unauthorized', message: 'Token Notion invalide, expiré ou révoqué.' };
      case APIErrorCode.RestrictedResource:
        return { code: 'unauthorized', message: 'La connexion Notion n’a pas les droits nécessaires (lecture, modification, insertion de contenu).' };
      case APIErrorCode.ObjectNotFound:
        return { code: 'not_found', message: NOT_SHARED };
      case APIErrorCode.RateLimited:
      case APIErrorCode.ServiceOverload:
      case APIErrorCode.ServiceUnavailable:
        return { code: 'busy', message: BUSY };
      // Transaction refusée sans rien écrire (autre modification au même moment) : on peut réessayer.
      case APIErrorCode.ConflictError:
        return { code: 'busy', message: 'Notion a refusé la modification (une autre était en cours au même moment).' };
      case APIErrorCode.GatewayTimeout:
        return { code: 'timeout', message: TIMEOUT };
      case APIErrorCode.InternalServerError:
        return { code: 'unknown', message: 'Erreur interne de Notion. Réessaie dans un moment.' };
      case APIErrorCode.ValidationError:
        if (/archived|in_trash|in trash/i.test(e.message)) return { code: 'not_found', message: IN_TRASH };
        return { code: 'unknown', message: `Notion a refusé la modification : ${e.message}` };
      default:
        return { code: 'unknown', message: `Erreur Notion (${e.code}) : ${e.message}` };
    }
  }
  if (isNotionClientError(e) && e.code === ClientErrorCode.RequestTimeout) return { code: 'timeout', message: TIMEOUT };
  // Réponse qui ne vient pas de l'API (page d'erreur d'un intermédiaire, souvent 502 / 503).
  if (UnknownHTTPResponseError.isUnknownHTTPResponseError(e)) {
    if (e.status === 429 || e.status === 502 || e.status === 503) return { code: 'busy', message: BUSY };
    if (e.status === 504) return { code: 'timeout', message: TIMEOUT };
    return { code: 'unknown', message: `Réponse inattendue de Notion (HTTP ${e.status}).` };
  }
  if (e instanceof TypeError && /fetch failed|network/i.test(e.message)) {
    return { code: 'network', message: 'Impossible de joindre Notion. Vérifie ta connexion Internet.' };
  }
  return { code: 'unknown', message: e instanceof Error ? e.message : String(e) };
}

import { describe, expect, it } from 'vitest';
import { APIErrorCode, APIResponseError, UnknownHTTPResponseError } from '@notionhq/client';
import { isRetryable } from '@shared/types';
import { toAppError } from './errors';

const api = (code: APIErrorCode, message = 'x', status = 400) =>
  new APIResponseError({ code, status, message, headers: new Headers(), rawBodyText: '', additional_data: undefined, request_id: undefined });
const http = (status: number) => new UnknownHTTPResponseError({ status, message: undefined, headers: new Headers(), rawBodyText: '<html>' });

describe('erreurs Notion', () => {
  it('page pas partagée : explique comment la partager', () => {
    const e = toAppError(api(APIErrorCode.ObjectNotFound));
    expect(e.code).toBe('not_found');
    expect(e.message).toMatch(/Connexions/);
  });

  it('page à la corbeille', () => {
    const e = toAppError(api(APIErrorCode.ValidationError, "Can't edit block that is archived. You must unarchive the block before editing."));
    expect(e).toMatchObject({ code: 'not_found' });
    expect(e.message).toMatch(/corbeille/);
  });

  it('surcharge, conflit, coupure : réessayés ; délai dépassé et erreur interne : non', () => {
    const retry = (e: unknown) => isRetryable(toAppError(e));
    expect(retry(api(APIErrorCode.RateLimited, 'x', 429))).toBe(true);
    expect(retry(api(APIErrorCode.ConflictError, 'x', 409))).toBe(true);
    expect(retry(api(APIErrorCode.ServiceUnavailable, 'x', 503))).toBe(true);
    expect(retry(http(502))).toBe(true);
    expect(retry(new TypeError('fetch failed'))).toBe(true);
    expect(retry(api(APIErrorCode.GatewayTimeout, 'x', 504))).toBe(false);
    expect(retry(http(504))).toBe(false);
    expect(retry(api(APIErrorCode.InternalServerError, 'x', 500))).toBe(false);
  });

  it('autre refus : message de Notion repris', () => {
    expect(toAppError(api(APIErrorCode.ValidationError, 'body.x should be a string')).message).toBe('Notion a refusé la modification : body.x should be a string');
    expect(toAppError(http(418)).message).toBe('Réponse inattendue de Notion (HTTP 418).');
  });
});

/**
 * What every call returns: a value, or an expected failure as data (nothing is thrown for those), so callers switch
 * over `error.kind` and, for problems, over `error.problem.code`, exhaustively.
 */
import type { Problem } from './schemas.ts';

export type Result<T, E = ComandesError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type ComandesError =
  /** comandes answered with a problem+json: the order was refused, the token is wrong… */
  | { readonly kind: 'problem'; readonly problem: Problem }
  /** No answer: the phone is offline or the network failed (`offline`), or the call ran out of time (`timeout`). */
  | { readonly kind: 'network'; readonly reason: 'offline' | 'timeout' }
  /** The caller's AbortSignal ended the call. */
  | { readonly kind: 'aborted' }
  /** An answer that isn't what /v1 says: not JSON, a shape that doesn't parse, an HTML error page (`status` 0 = none). */
  | { readonly kind: 'badResponse'; readonly status: number; readonly message: string };

export function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value };
}

export function err<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error };
}

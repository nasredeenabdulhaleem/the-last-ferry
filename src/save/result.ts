import { ERROR_TEXT } from './strings';
import type { Result, SaveError, SaveErrorCode } from './types';

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function saveError(code: SaveErrorCode, detail: string | null = null): SaveError {
  return { code, message: ERROR_TEXT[code], detail };
}

export function fail<T = never>(code: SaveErrorCode, detail: string | null = null): Result<T> {
  return { ok: false, error: saveError(code, detail) };
}

export function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

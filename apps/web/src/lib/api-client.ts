import type { AppType } from '@spt/api';
import { DetailedError, hc, parseResponse } from 'hono/client';

// Hono RPC のクライアント。API の入力と返り値の型が apps/api からそのまま来る
export const client = hc<AppType>('/');

export { parseResponse };

// API のエラーを、画面に出せる文言と HTTP ステータスにする
export const toApiError = (err: unknown): { status?: number; message: string } => {
  if (err instanceof DetailedError) {
    const data = (err.detail as { data?: { message?: unknown } } | undefined)?.data;
    const message = typeof data?.message === 'string' ? data.message : err.message;
    return { status: err.statusCode as number | undefined, message };
  }
  return { message: '通信に失敗しました' };
};

export const isConflict = (err: unknown) => toApiError(err).status === 409;

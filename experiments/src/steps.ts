import type pg from 'pg';

// 1 つの SQL を流した結果
export type StepResult = {
  label: string;
  sql: string;
  ok: boolean;
  // 成功: 行数や値の要約 / 失敗: SQLSTATE とエラー文
  detail: string;
  // かかった時間と、終わった時刻（並べ替え用）
  ms: number;
  endedAt: number;
};

const describeError = (err: unknown) => {
  if (err instanceof Error) {
    const code = 'code' in err && typeof err.code === 'string' ? `${err.code} ` : '';
    return `${code}${err.message}`;
  }
  return String(err);
};

const describeRows = (res: pg.QueryResult) => {
  if (res.rows.length > 0 && res.rows.length <= 3) {
    return res.rows.map((row) => JSON.stringify(row)).join(' ');
  }
  return `${res.command} ${res.rowCount ?? ''}`.trim();
};

// SQL を 1 つ流し、成功しても失敗しても結果を返す（失敗で実験を止めない）
export const run = async (client: pg.Client, label: string, sql: string): Promise<StepResult> => {
  const started = performance.now();
  try {
    const res = await client.query(sql);
    const endedAt = performance.now();
    return { label, sql, ok: true, detail: describeRows(res), ms: endedAt - started, endedAt };
  } catch (err) {
    const endedAt = performance.now();
    return { label, sql, ok: false, detail: describeError(err), ms: endedAt - started, endedAt };
  }
};

// 後片付けや下準備。失敗しても気にしない（前回の残りを消すため）
export const quietly = async (client: pg.Client, ...sqls: string[]) => {
  for (const sql of sqls) {
    await client.query(sql).catch(() => undefined);
  }
};

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

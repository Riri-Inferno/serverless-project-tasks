import { drizzle } from '@aws/aurora-dsql-drizzle';
import pg from 'pg';
import * as schema from './schema.ts';

// ローカル専用の補い。dsql-emulator 0.3.0 の sys.wait_for_job は成否（succeeded）を返さないため、
// 公式アダプタの migrate が ASYNC ジョブ（CREATE INDEX ASYNC など）を失敗扱いにしてしまう。
// エミュレータはジョブをその場で終わらせるので、sys.jobs の状態を見て成否を返す SELECT に読み替える。
// エミュレータが対応したら、この関数ごと消す
const WAIT_FOR_JOB = /^\s*CALL\s+sys\.wait_for_job\s*\(/i;
const JOB_SUCCEEDED_SQL = `SELECT status = 'completed' AS succeeded FROM sys.jobs WHERE job_id = $1`;

const patchWaitForJob = (client: pg.PoolClient) => {
  const query = client.query.bind(client) as (...args: unknown[]) => unknown;
  client.query = ((config: unknown, ...rest: unknown[]) => {
    const text = typeof config === 'string' ? config : (config as { text?: string } | null)?.text;
    if (text === undefined || !WAIT_FOR_JOB.test(text)) {
      return query(config, ...rest);
    }
    const replaced =
      typeof config === 'string'
        ? JOB_SUCCEEDED_SQL
        : { ...(config as object), text: JOB_SUCCEEDED_SQL };
    return query(replaced, ...rest);
  }) as typeof client.query;
};

// DATABASE_URL があればローカル（dsql-emulator）、なければ本物の DSQL につなぐ
export const createDb = () => {
  const localUrl = process.env.DATABASE_URL;
  if (localUrl) {
    // エミュレータは自己署名の証明書で TLS を受けるので、証明書の検証はしない（ローカル専用）
    const pool = new pg.Pool({ connectionString: localUrl, ssl: { rejectUnauthorized: false } });
    pool.on('connect', patchWaitForJob);
    return drizzle({ client: pool, schema });
  }

  const host = process.env.DSQL_ENDPOINT;
  const user = process.env.DSQL_USER;
  if (!host || !user) {
    throw new Error('DATABASE_URL か、DSQL_ENDPOINT と DSQL_USER のどちらかを設定してください');
  }
  // IAM トークンの発行と更新はアダプタ（公式コネクタ）がやる。
  // DSQL の接続は 1時間で切れるので、その前にプールが作り直すようにする
  return drizzle({ connection: { host, user, maxLifetimeSeconds: 50 * 60 }, schema });
};

export type Db = ReturnType<typeof createDb>;

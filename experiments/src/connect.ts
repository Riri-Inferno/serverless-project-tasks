import { AuroraDSQLClient } from '@aws/aurora-dsql-node-postgres-connector';
import pg from 'pg';

// 実験を流す相手。同じ SQL を 3 つに流して比べる
export const targets = ['pg', 'emulator', 'dsql'] as const;
export type Target = (typeof targets)[number];

export const targetLabels: Record<Target, string> = {
  pg: '普通の PostgreSQL 16',
  emulator: 'dsql-emulator 0.3.0',
  dsql: 'Aurora DSQL',
};

// 接続を 1 本作る。同時更新の実験では 2 本使う
export const connect = async (target: Target): Promise<pg.Client> => {
  const client = createClient(target);
  await client.connect();
  return client;
};

const createClient = (target: Target): pg.Client => {
  switch (target) {
    case 'pg':
      return new pg.Client({
        connectionString: 'postgres://postgres:postgres@localhost:5433/postgres',
      });
    case 'emulator':
      // エミュレータは自己署名の証明書で TLS を受ける（ローカル専用なので検証しない）
      return new pg.Client({
        connectionString: 'postgres://admin:local@localhost:5432/postgres',
        ssl: { rejectUnauthorized: false },
      });
    case 'dsql': {
      // 本物の DSQL。IAM トークンの発行は公式コネクタに任せる（認証情報は環境変数から）
      const host = process.env.DSQL_ENDPOINT;
      if (!host)
        throw new Error(
          'DSQL_ENDPOINT（<クラスタ ID>.dsql.ap-northeast-1.on.aws）を設定してください',
        );
      return new AuroraDSQLClient({ host, user: 'admin', region: 'ap-northeast-1' });
    }
  }
};

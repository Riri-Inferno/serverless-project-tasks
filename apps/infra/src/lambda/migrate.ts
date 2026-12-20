import path from 'node:path';
import { createDb, migrate, sql } from '@spt/db';

// マイグレーション用の Lambda（CDK の Trigger からデプロイのたびに呼ばれる）。admin で接続する。
// 1. マイグレーションを流す
// 2. API 用の DB ユーザーを用意し、API の Lambda の IAM ロールとひも付けて、テーブルの読み書きだけを許す
// どの手順も、何度実行しても同じ結果になるようにしてある
export const handler = async () => {
  const apiDbUser = requireEnv('API_DB_USER');
  const apiRoleArn = requireEnv('API_ROLE_ARN');
  const db = createDb();

  try {
    const result = await migrate(db, { migrationsFolder: path.join(__dirname, 'drizzle') });
    if (!result.success) {
      throw new Error(`マイグレーションに失敗しました: ${JSON.stringify(result.error)}`);
    }
    console.log(`マイグレーション完了: ${result.appliedStatements} 文を適用`);

    // DDL（ロールや権限の変更）は 1 文ずつ、それぞれ別のトランザクションで流す。
    // 直前の DDL で設計図（カタログ）が変わると、プールの別の接続が OC001（40001）になることがあるので、
    // 衝突したらやり直す（transactionWithRetry）
    const runDdl = (statement: string) =>
      db
        .transactionWithRetry((tx) => tx.execute(sql.raw(statement)))
        .catch((err: unknown) => {
          throw new Error(`${statement} が失敗しました: ${describeDbError(err)}`);
        });

    const roles = await db.execute(sql`SELECT 1 FROM pg_roles WHERE rolname = ${apiDbUser}`);
    if (roles.rows.length === 0) {
      await runDdl(`CREATE ROLE ${apiDbUser} WITH LOGIN`);
    }
    const mappings = await db.execute(
      sql`SELECT 1 FROM sys.iam_pg_role_mappings WHERE pg_role_name = ${apiDbUser} AND arn = ${apiRoleArn}`,
    );
    if (mappings.rows.length === 0) {
      await runDdl(`AWS IAM GRANT ${apiDbUser} TO '${apiRoleArn}'`);
    }
    // public スキーマの USAGE は、もともと全員（PUBLIC）に付いているので付与しない
    // （付与しようとしたら DSQL で失敗した。2026-12-20）
    await runDdl(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${apiDbUser}`,
    );
    console.log(`DB ユーザー ${apiDbUser} の準備完了`);
  } finally {
    await db.$client.end();
  }
};

// Drizzle は DB のエラーを包むので、中の pg のエラー（コードと文）まで取り出す。
// ロールバックでログが消えても、CloudFormation のイベントに原因が残るようにするため
const describeDbError = (err: unknown): string => {
  const messages: string[] = [];
  let current: unknown = err;
  while (current instanceof Error) {
    const code = 'code' in current && typeof current.code === 'string' ? `[${current.code}] ` : '';
    messages.push(`${code}${current.message.split('\n')[0]}`);
    current = current.cause;
  }
  return messages.join(' ← ');
};

const requireEnv = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} がありません`);
  return value;
};

import { fileURLToPath } from 'node:url';
import { migrate } from '@aws/aurora-dsql-drizzle';
import { createDb } from './client.ts';

// drizzle/ のマイグレーションを、1文ずつ別のトランザクションで流す（公式アダプタの migrate）
const db = createDb();
const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

try {
  const result = await migrate(db, { migrationsFolder });
  if (!result.success) {
    console.error('マイグレーションに失敗しました', result.error);
    process.exitCode = 1;
  } else {
    console.log(
      `マイグレーション完了: ${result.appliedStatements} 文を適用（全 ${result.totalStatements} 文）`,
    );
  }
} finally {
  await db.$client.end();
}

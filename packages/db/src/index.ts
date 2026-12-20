// クエリの部品は、このパッケージの drizzle-orm から渡す（別のコピーを使うと型が合わない）

// マイグレーション（公式アダプタ）。ローカルの CLI と AWS のマイグレーション用 Lambda で使う
export { migrate } from '@aws/aurora-dsql-drizzle';
export { and, asc, eq, sql } from 'drizzle-orm';
export { createDb, type Db } from './client.ts';
export * from './schema.ts';

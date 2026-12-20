import { defineConfig } from 'drizzle-kit';

// drizzle-kit の設定（SQL の生成だけに使う。流すのは src/migrate.ts）
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
});

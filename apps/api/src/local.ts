import { serve } from '@hono/node-server';
import { createDb } from '@spt/db';
import { createApp } from './app.ts';

// ローカルで動かす入口。AWS では API Gateway の代わりに、この Node のサーバーが直接受ける
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: createApp(createDb()).fetch, port }, (info) => {
  console.log(`API を起動しました: http://localhost:${info.port}/api/health`);
});

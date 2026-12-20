import { handle } from '@hono/aws-lambda';
import { createDb } from '@spt/db';
import { createApp } from './app.ts';

// Lambda の入口（API Gateway の HTTP API から呼ばれる）。DB の接続プールは呼び出しをまたいで使い回す
export const handler = handle(createApp(createDb()));

import { createDb } from '@spt/db';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';

// API の結合テスト。本物の DB（ローカルと CI では dsql-emulator）にマイグレーションを流してから実行する。
// サーバーは立てず、Hono の app.request() で直接呼ぶ
process.env.DATABASE_URL ??= 'postgres://admin:local@localhost:5432/postgres';
const db = createDb();
const app = createApp(db);

// テストで作ったプロジェクトは最後に消す（タスクは CASCADE で一緒に消える）
const createdIds: string[] = [];
afterAll(async () => {
  for (const id of createdIds) {
    await app.request(`/api/projects/${id}`, { method: 'DELETE' });
  }
  await db.$client.end();
});

const json = (method: string, body: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

type Project = { id: string; name: string; version: number };
type Task = { id: string; projectId: string; title: string; status: string; version: number };

const createProject = async (name: string) => {
  const res = await app.request('/api/projects', json('POST', { name }));
  expect(res.status).toBe(201);
  const project = (await res.json()) as Project;
  createdIds.push(project.id);
  return project;
};

describe('プロジェクト', () => {
  it('作成すると version 1 で返り、一覧に出る', async () => {
    const project = await createProject('テスト: 作成');
    expect(project.version).toBe(1);

    const list = (await (await app.request('/api/projects')).json()) as Project[];
    expect(list.map((p) => p.id)).toContain(project.id);
  });

  it('更新すると version が上がり、古い version での更新は 409 になる', async () => {
    const project = await createProject('テスト: 楽観ロック');

    const updated = await app.request(
      `/api/projects/${project.id}`,
      json('PATCH', { name: '更新後', version: 1 }),
    );
    expect(updated.status).toBe(200);
    expect(((await updated.json()) as Project).version).toBe(2);

    const stale = await app.request(
      `/api/projects/${project.id}`,
      json('PATCH', { name: '上書き', version: 1 }),
    );
    expect(stale.status).toBe(409);
  });

  it('入力が不正なら 400、存在しないなら 404', async () => {
    expect((await app.request('/api/projects', json('POST', { name: '' }))).status).toBe(400);
    expect((await app.request('/api/projects/not-a-uuid/tasks')).status).toBe(400);
    expect(
      (await app.request('/api/projects/00000000-0000-4000-8000-000000000000/tasks')).status,
    ).toBe(404);
  });
});

describe('タスク', () => {
  it('状態を変えられ、ENUM の代わりの CHECK 制約の外の値は 400 になる', async () => {
    const project = await createProject('テスト: タスク');
    const created = await app.request(
      `/api/projects/${project.id}/tasks`,
      json('POST', { title: 'やること' }),
    );
    expect(created.status).toBe(201);
    const task = (await created.json()) as Task;
    expect(task.status).toBe('todo');

    const done = await app.request(
      `/api/tasks/${task.id}`,
      json('PATCH', { status: 'done', version: 1 }),
    );
    expect(((await done.json()) as Task).status).toBe('done');

    const invalid = await app.request(
      `/api/tasks/${task.id}`,
      json('PATCH', { status: 'wip', version: 2 }),
    );
    expect(invalid.status).toBe(400);
  });

  it('存在しないプロジェクトにタスクを作ると、外部キー違反で 404 になる', async () => {
    const res = await app.request(
      '/api/projects/00000000-0000-4000-8000-000000000000/tasks',
      json('POST', { title: '迷子' }),
    );
    expect(res.status).toBe(404);
  });

  it('プロジェクトを消すと、ON DELETE CASCADE でタスクも消える', async () => {
    const project = await createProject('テスト: CASCADE');
    const created = await app.request(
      `/api/projects/${project.id}/tasks`,
      json('POST', { title: '道連れ' }),
    );
    const task = (await created.json()) as Task;

    expect((await app.request(`/api/projects/${project.id}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    // タスクだけを消そうとすると 404（もう DB にない）
    expect((await app.request(`/api/tasks/${task.id}`, { method: 'DELETE' })).status).toBe(404);
  });
});

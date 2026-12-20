import { zValidator as zodValidator } from '@hono/zod-validator';
import { and, asc, type Db, eq, projects, sql, taskStatuses, tasks } from '@spt/db';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

// 入力チェック。失敗したら、ほかのエラーと同じ { message } の形で 400 を返す
const zValidator = <Target extends 'json' | 'param', Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) =>
  zodValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json({ message: z.prettifyError(result.error) }, 400);
    }
  });

const idParam = z.object({ id: z.uuid() });
const name = z.string().trim().min(1).max(100);
const title = z.string().trim().min(1).max(200);
const status = z.enum(taskStatuses);
// 楽観ロック。画面が読み込んだときの version を送ってもらい、DB と食い違っていたら 409 にする
const version = z.number().int().positive();

const createProjectBody = z.object({ name });
const updateProjectBody = z.object({ name, version });
const createTaskBody = z.object({ title, status: status.optional() });
const updateTaskBody = z
  .object({ title: title.optional(), status: status.optional(), version })
  .refine((body) => body.title !== undefined || body.status !== undefined, {
    message: 'title か status のどちらかを指定してください',
  });

const notFound = (what: string) => new HTTPException(404, { message: `${what}が見つかりません` });
const conflict = () =>
  new HTTPException(409, { message: 'ほかの人が先に更新しました。読み込み直してください' });

// pg のエラーコード。Drizzle はエラーを包むので cause もたどる
const pgErrorCode = (err: unknown): string | undefined => {
  if (typeof err !== 'object' || err === null) return undefined;
  if ('code' in err && typeof err.code === 'string') return err.code;
  return 'cause' in err ? pgErrorCode(err.cause) : undefined;
};

// ルートはつなげて書く（Hono RPC で画面側に API の型を渡すため。分けて書くと型が伝わらない）
export const createApp = (db: Db) =>
  new Hono()
    .basePath('/api')
    .onError((err, c) => {
      if (err instanceof HTTPException) {
        return c.json({ message: err.message }, err.status);
      }
      // 外部キー違反: 親のプロジェクトが（同時に）消された
      if (pgErrorCode(err) === '23503') {
        return c.json({ message: 'プロジェクトが見つかりません' }, 404);
      }
      console.error(err);
      return c.json({ message: 'サーバーでエラーが発生しました' }, 500);
    })
    .get('/health', (c) => c.json({ ok: true, version: process.env.APP_VERSION ?? 'local' }))

    // ---- プロジェクト ----

    .get('/projects', async (c) => {
      const rows = await db.select().from(projects).orderBy(asc(projects.createdAt));
      return c.json(rows);
    })
    .post('/projects', zValidator('json', createProjectBody), async (c) => {
      const body = c.req.valid('json');
      const [row] = await db.transactionWithRetry((tx) =>
        tx.insert(projects).values({ name: body.name }).returning(),
      );
      if (!row) throw new Error('作成したプロジェクトが返ってきませんでした');
      return c.json(row, 201);
    })
    .patch(
      '/projects/:id',
      zValidator('param', idParam),
      zValidator('json', updateProjectBody),
      async (c) => {
        const { id } = c.req.valid('param');
        const body = c.req.valid('json');
        const row = await db.transactionWithRetry(async (tx) => {
          const [updated] = await tx
            .update(projects)
            .set({ name: body.name, version: sql`${projects.version} + 1`, updatedAt: sql`now()` })
            .where(and(eq(projects.id, id), eq(projects.version, body.version)))
            .returning();
          if (updated) return updated;
          // 更新できなかった理由を見分ける: 行がない（404）か、version が食い違った（409）か
          const [exists] = await tx
            .select({ id: projects.id })
            .from(projects)
            .where(eq(projects.id, id));
          throw exists ? conflict() : notFound('プロジェクト');
        });
        return c.json(row, 200);
      },
    )
    // タスクは外部キーの ON DELETE CASCADE で DB が一緒に消す
    .delete('/projects/:id', zValidator('param', idParam), async (c) => {
      const { id } = c.req.valid('param');
      const deleted = await db.transactionWithRetry((tx) =>
        tx.delete(projects).where(eq(projects.id, id)).returning({ id: projects.id }),
      );
      if (deleted.length === 0) throw notFound('プロジェクト');
      return c.body(null, 204);
    })

    // ---- タスク ----

    .get('/projects/:id/tasks', zValidator('param', idParam), async (c) => {
      const { id } = c.req.valid('param');
      const [project] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, id));
      if (!project) throw notFound('プロジェクト');
      const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, id))
        .orderBy(asc(tasks.createdAt));
      return c.json(rows, 200);
    })
    // 親のプロジェクトがなければ外部キー違反になり、onError で 404 にする
    .post(
      '/projects/:id/tasks',
      zValidator('param', idParam),
      zValidator('json', createTaskBody),
      async (c) => {
        const { id } = c.req.valid('param');
        const body = c.req.valid('json');
        const [row] = await db.transactionWithRetry((tx) =>
          tx
            .insert(tasks)
            .values({ projectId: id, title: body.title, status: body.status })
            .returning(),
        );
        if (!row) throw new Error('作成したタスクが返ってきませんでした');
        return c.json(row, 201);
      },
    )
    .patch(
      '/tasks/:id',
      zValidator('param', idParam),
      zValidator('json', updateTaskBody),
      async (c) => {
        const { id } = c.req.valid('param');
        const body = c.req.valid('json');
        const row = await db.transactionWithRetry(async (tx) => {
          const [updated] = await tx
            .update(tasks)
            .set({
              title: body.title,
              status: body.status,
              version: sql`${tasks.version} + 1`,
              updatedAt: sql`now()`,
            })
            .where(and(eq(tasks.id, id), eq(tasks.version, body.version)))
            .returning();
          if (updated) return updated;
          const [exists] = await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id));
          throw exists ? conflict() : notFound('タスク');
        });
        return c.json(row, 200);
      },
    )
    .delete('/tasks/:id', zValidator('param', idParam), async (c) => {
      const { id } = c.req.valid('param');
      const deleted = await db.transactionWithRetry((tx) =>
        tx.delete(tasks).where(eq(tasks.id, id)).returning({ id: tasks.id }),
      );
      if (deleted.length === 0) throw notFound('タスク');
      return c.body(null, 204);
    });

// 画面（apps/web）が Hono RPC で使う API の型
export type AppType = ReturnType<typeof createApp>;

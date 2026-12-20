import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// 主キーはランダムな UUID（v4）。DSQL は主キーの範囲でデータを分けて置くので、
// 時刻順のキー（UUID v7 や連番）だと新しい行が同じ範囲に集まって衝突しやすい
const id = () => uuid('id').primaryKey().defaultRandom();

// 楽観ロック用。DSQL は後から NOT NULL の列を足せない可能性があるので最初から持たせる
const version = () => integer('version').notNull().default(1);

const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const projects = pgTable('projects', {
  id: id(),
  name: text('name').notNull(),
  version: version(),
  ...timestamps(),
});

export const taskStatuses = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    // プロジェクトを消すと、そのタスクも DB が一緒に消す（消える行も 1トランザクション 3000 行の上限に数える）
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    // DSQL は ENUM 型（CREATE TYPE）が使えないので、text と CHECK 制約で表す
    status: text('status').$type<TaskStatus>().notNull().default('todo'),
    version: version(),
    ...timestamps(),
  },
  (t) => [
    check('tasks_status_check', sql`${t.status} in ('todo', 'doing', 'done')`),
    // プロジェクトごとのタスク一覧と、CASCADE で子を探すときに使う
    index('tasks_project_id_idx').on(t.projectId),
  ],
);

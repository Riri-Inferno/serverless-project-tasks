import type pg from 'pg';
import { quietly, run, type StepResult, sleep } from './steps.ts';

// 実験の一覧。公式の移行ガイド（PostgreSQL との違い）の項目に沿って並べ、最後に表にないものを置く。
// https://docs.aws.amazon.com/aurora-dsql/latest/userguide/working-with-postgresql-compatibility-migration-guide.html
//
// 各実験は自分で作ったテーブル（exp_ で始まる名前）だけを使い、最初と最後に消す。
// DSQL のルールに合わせ、DDL と DML は 1 文ずつ別のトランザクション（自動コミット）で流す

export type Experiment = {
  id: string;
  title: string;
  // 公式の表のどの項目を確かめるか
  official: string;
  run: (open: () => Promise<pg.Client>) => Promise<StepResult[]>;
};

// 2 本の接続を使う実験で、ロック待ちを観察するための待ち時間
const HOLD_MS = 1500;

// 1 本の接続で、下準備 → 本番 → 後片付けを流す
const single =
  (
    setup: string[],
    body: (c: pg.Client) => Promise<StepResult[]>,
    cleanup: string[],
  ): Experiment['run'] =>
  async (open) => {
    const c = await open();
    try {
      await quietly(c, ...cleanup, ...setup);
      return await body(c);
    } finally {
      await quietly(c, 'ROLLBACK', ...cleanup);
      await c.end();
    }
  };

export const experiments: Experiment[] = [
  {
    id: 'env',
    title: '照合順序・タイムゾーン・分離レベル',
    official: '照合順序は C、タイムゾーンは UTC、分離レベルは Repeatable Read 固定',
    run: single(
      [],
      async (c) => [
        await run(c, 'バージョン', 'SHOW server_version'),
        await run(c, '照合順序', "SELECT datcollate FROM pg_database WHERE datname = 'postgres'"),
        await run(c, 'タイムゾーン', 'SHOW TimeZone'),
        await run(c, '既定の分離レベル', 'SHOW default_transaction_isolation'),
      ],
      [],
    ),
  },
  {
    id: 'ddl-two',
    title: '1 トランザクションに DDL を 2 文',
    official: 'トランザクションに含められる DDL は 1 文まで',
    run: single(
      [],
      async (c) => [
        await run(c, 'BEGIN', 'BEGIN'),
        await run(c, '1 文目の DDL', 'CREATE TABLE exp_two_a (id int PRIMARY KEY)'),
        await run(c, '2 文目の DDL', 'CREATE TABLE exp_two_b (id int PRIMARY KEY)'),
        await run(c, 'COMMIT', 'COMMIT'),
      ],
      ['DROP TABLE IF EXISTS exp_two_a', 'DROP TABLE IF EXISTS exp_two_b'],
    ),
  },
  {
    id: 'ddl-dml',
    title: 'DDL と DML を同じトランザクションで',
    official: 'DDL と DML は別のトランザクションにする',
    run: single(
      [],
      async (c) => [
        await run(c, 'BEGIN', 'BEGIN'),
        await run(c, 'CREATE TABLE', 'CREATE TABLE exp_mix (id int PRIMARY KEY)'),
        await run(c, 'INSERT', 'INSERT INTO exp_mix VALUES (1)'),
        await run(c, 'COMMIT', 'COMMIT'),
      ],
      ['DROP TABLE IF EXISTS exp_mix'],
    ),
  },
  {
    id: 'index',
    title: 'インデックスの作成',
    official: 'CREATE INDEX ではなく CREATE INDEX ASYNC を使う',
    run: single(
      ['CREATE TABLE exp_idx (id int PRIMARY KEY, v int)'],
      async (c) => [
        await run(c, 'CREATE INDEX（同期）', 'CREATE INDEX exp_idx_sync ON exp_idx (v)'),
        await run(c, 'CREATE INDEX ASYNC', 'CREATE INDEX ASYNC exp_idx_async ON exp_idx (v)'),
      ],
      ['DROP TABLE IF EXISTS exp_idx'],
    ),
  },
  {
    id: 'truncate',
    title: 'TRUNCATE',
    official: 'TRUNCATE ではなく DELETE を使う',
    run: single(
      ['CREATE TABLE exp_trunc (id int PRIMARY KEY)', 'INSERT INTO exp_trunc VALUES (1)'],
      async (c) => [
        await run(c, 'TRUNCATE', 'TRUNCATE exp_trunc'),
        await run(c, 'DELETE', 'DELETE FROM exp_trunc'),
      ],
      ['DROP TABLE IF EXISTS exp_trunc'],
    ),
  },
  {
    id: 'temp',
    title: '一時テーブル',
    official: '一時テーブルはない（CTE か普通のテーブルを使う）',
    run: single(
      [],
      async (c) => [await run(c, 'CREATE TEMP TABLE', 'CREATE TEMP TABLE exp_tmp (id int)')],
      ['DROP TABLE IF EXISTS exp_tmp'],
    ),
  },
  {
    id: 'database',
    title: 'データベースの追加',
    official: 'クラスタにつき DB は postgres の 1 つだけ',
    run: single([], async (c) => [await run(c, 'CREATE DATABASE', 'CREATE DATABASE exp_db')], [
      'DROP DATABASE IF EXISTS exp_db',
    ]),
  },
  {
    id: 'occ-update',
    title: '同じ行を 2 つのトランザクションで同時に更新',
    official: '競合するとロック待ちではなくシリアル化エラー（公式が「主な違い」と書く点）',
    run: async (open) => concurrentUpdate(open, 'BEGIN'),
  },
  {
    id: 'occ-update-rr',
    title: '同じ行を同時に更新（分離レベルを Repeatable Read に揃えた場合）',
    official: '同上。普通の PostgreSQL の分離レベルを DSQL と揃えて比べる',
    run: async (open) => concurrentUpdate(open, 'BEGIN ISOLATION LEVEL REPEATABLE READ'),
  },
  {
    id: 'fk-conflict',
    title: '親を消すトランザクションと、子を足すトランザクションが同時に走る',
    official: '外部キーの検査も、ロック待ちではなくコミット時の競合判定になる',
    run: async (open) => {
      const c1 = await open();
      const c2 = await open();
      const cleanup = ['DROP TABLE IF EXISTS exp_fk_child', 'DROP TABLE IF EXISTS exp_fk_parent'];
      try {
        await quietly(c1, ...cleanup);
        await quietly(
          c1,
          'CREATE TABLE exp_fk_parent (id int PRIMARY KEY)',
          'CREATE TABLE exp_fk_child (id int PRIMARY KEY, parent_id int REFERENCES exp_fk_parent (id))',
          'INSERT INTO exp_fk_parent VALUES (1)',
        );
        const results: StepResult[] = [];
        results.push(await run(c1, '[A] BEGIN', 'BEGIN'));
        results.push(await run(c2, '[B] BEGIN', 'BEGIN'));
        results.push(await run(c1, '[A] 親を削除', 'DELETE FROM exp_fk_parent WHERE id = 1'));
        // B の INSERT は、普通の PostgreSQL では A のロックで待たされる
        const insert = run(c2, '[B] 子を追加', 'INSERT INTO exp_fk_child VALUES (1, 1)');
        await sleep(HOLD_MS);
        results.push(await run(c1, '[A] COMMIT', 'COMMIT'));
        results.push(await insert);
        results.push(await run(c2, '[B] COMMIT', 'COMMIT'));
        results.push(
          await run(c1, '最終: 子の件数', 'SELECT count(*) AS children FROM exp_fk_child'),
        );
        return results;
      } finally {
        await quietly(c2, 'ROLLBACK');
        await quietly(c1, 'ROLLBACK', ...cleanup);
        await Promise.all([c1.end(), c2.end()]);
      }
    },
  },
  {
    id: 'rows-3000',
    title: '1 トランザクションで 3,000 行・3,001 行を追加',
    official: '1 トランザクションで変更できるのは 3,000 行まで',
    run: single(
      ['CREATE TABLE exp_rows (id int PRIMARY KEY)'],
      async (c) => [
        await run(
          c,
          '3,000 行を追加',
          'INSERT INTO exp_rows SELECT g FROM generate_series(1, 3000) AS g',
        ),
        await run(c, '3,000 行を削除', 'DELETE FROM exp_rows'),
        await run(
          c,
          '3,001 行を追加',
          'INSERT INTO exp_rows SELECT g FROM generate_series(1, 3001) AS g',
        ),
      ],
      ['DROP TABLE IF EXISTS exp_rows'],
    ),
  },
  {
    id: 'cascade-3000',
    title: 'ON DELETE CASCADE で子が 3,001 行消える削除',
    official: 'CASCADE で消える行も 3,000 行の上限に数える（外部キーのページ）',
    run: single(
      [
        'CREATE TABLE exp_cas_parent (id int PRIMARY KEY)',
        'CREATE TABLE exp_cas_child (id int PRIMARY KEY, parent_id int REFERENCES exp_cas_parent (id) ON DELETE CASCADE)',
        'INSERT INTO exp_cas_parent VALUES (1)',
        // 3,000 行の上限に収まるよう、子は 2 回に分けて入れる
        'INSERT INTO exp_cas_child SELECT g, 1 FROM generate_series(1, 2000) AS g',
        'INSERT INTO exp_cas_child SELECT g, 1 FROM generate_series(2001, 3001) AS g',
      ],
      async (c) => [
        await run(c, '子の件数', 'SELECT count(*) AS children FROM exp_cas_child'),
        await run(c, '親を削除', 'DELETE FROM exp_cas_parent WHERE id = 1'),
        await run(c, '削除後の子の件数', 'SELECT count(*) AS children FROM exp_cas_child'),
      ],
      ['DROP TABLE IF EXISTS exp_cas_child', 'DROP TABLE IF EXISTS exp_cas_parent'],
    ),
  },
  {
    id: 'grant-public',
    title: 'public スキーマへの権限付与',
    official: '権限はスキーマ単位。public は admin が管理し、admin 以外は自分のスキーマに作る',
    run: single(
      ['CREATE ROLE exp_role'],
      async (c) => [
        await run(c, 'GRANT USAGE ON SCHEMA public', 'GRANT USAGE ON SCHEMA public TO exp_role'),
        await run(c, 'GRANT CREATE ON SCHEMA public', 'GRANT CREATE ON SCHEMA public TO exp_role'),
        await run(c, 'CREATE SCHEMA', 'CREATE SCHEMA exp_schema'),
        await run(
          c,
          'GRANT USAGE ON SCHEMA（自分で作ったスキーマ）',
          'GRANT USAGE ON SCHEMA exp_schema TO exp_role',
        ),
      ],
      [
        'REVOKE ALL ON SCHEMA public FROM exp_role',
        'DROP SCHEMA IF EXISTS exp_schema',
        'DROP ROLE IF EXISTS exp_role',
      ],
    ),
  },
  // ---- ここから公式の表にないもの ----
  {
    id: 'serial',
    title: 'serial（連番）の列',
    official: '（表にない）連番は「シーケンスと ID 列」のページへの案内だけ',
    run: single(
      [],
      async (c) => [
        await run(c, 'serial', 'CREATE TABLE exp_serial (id serial PRIMARY KEY)'),
        await run(
          c,
          'bigint の ID 列',
          'CREATE TABLE exp_identity (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY)',
        ),
        await run(
          c,
          'bigint の ID 列（CACHE 65536）',
          'CREATE TABLE exp_identity2 (id bigint GENERATED ALWAYS AS IDENTITY (CACHE 65536) PRIMARY KEY)',
        ),
      ],
      [
        'DROP TABLE IF EXISTS exp_serial',
        'DROP TABLE IF EXISTS exp_identity',
        'DROP TABLE IF EXISTS exp_identity2',
      ],
    ),
  },
  {
    id: 'add-not-null',
    title: '行があるテーブルに NOT NULL の列を後から足す',
    official: '（表にない）ALTER TABLE の構文に NOT NULL・SET NOT NULL が載っていない',
    run: single(
      ['CREATE TABLE exp_nn (id int PRIMARY KEY)', 'INSERT INTO exp_nn VALUES (1)'],
      async (c) => [
        await run(
          c,
          'NOT NULL DEFAULT 付き',
          'ALTER TABLE exp_nn ADD COLUMN a int NOT NULL DEFAULT 0',
        ),
        await run(c, 'DEFAULT だけ', 'ALTER TABLE exp_nn ADD COLUMN b int DEFAULT 0'),
        await run(c, '何も付けない', 'ALTER TABLE exp_nn ADD COLUMN c int'),
        await run(c, '値を埋める', 'UPDATE exp_nn SET c = 0'),
        await run(c, 'あとから SET NOT NULL', 'ALTER TABLE exp_nn ALTER COLUMN c SET NOT NULL'),
        await run(c, '最終: 行の中身', 'SELECT * FROM exp_nn'),
      ],
      ['DROP TABLE IF EXISTS exp_nn'],
    ),
  },
  {
    id: 'ddl-rollback',
    title: 'DDL を 1 文流して ROLLBACK',
    official: '（表にない）DDL を取り消せるか',
    run: single(
      [],
      async (c) => [
        await run(c, 'BEGIN', 'BEGIN'),
        await run(c, 'CREATE TABLE', 'CREATE TABLE exp_rb (id int PRIMARY KEY)'),
        await run(c, 'ROLLBACK', 'ROLLBACK'),
        await run(c, '最終: テーブルはあるか', "SELECT to_regclass('exp_rb') AS exists"),
      ],
      ['DROP TABLE IF EXISTS exp_rb'],
    ),
  },
  {
    id: 'stale-catalog',
    title: '別の接続で DDL を流したあとの SELECT',
    official: '（表にない）設計図（カタログ）が古い接続は OC001 になる（DDL のページ）',
    run: async (open) => {
      const c1 = await open();
      const c2 = await open();
      try {
        await quietly(c1, 'DROP TABLE IF EXISTS exp_cat');
        await quietly(c1, 'CREATE TABLE exp_cat (id int PRIMARY KEY)');
        const results: StepResult[] = [];
        results.push(await run(c2, '[B] SELECT（設計図を読み込む）', 'SELECT * FROM exp_cat'));
        results.push(await run(c1, '[A] 列を追加', 'ALTER TABLE exp_cat ADD COLUMN x int'));
        results.push(await run(c2, '[B] もう一度 SELECT', 'SELECT * FROM exp_cat'));
        results.push(await run(c2, '[B] さらにもう一度 SELECT', 'SELECT * FROM exp_cat'));
        return results;
      } finally {
        await quietly(c2, 'ROLLBACK');
        await quietly(c1, 'ROLLBACK', 'DROP TABLE IF EXISTS exp_cat');
        await Promise.all([c1.end(), c2.end()]);
      }
    },
  },
];

// 同じ行を 2 つのトランザクションで同時に更新する
async function concurrentUpdate(
  open: () => Promise<pg.Client>,
  begin: string,
): Promise<StepResult[]> {
  const c1 = await open();
  const c2 = await open();
  try {
    await quietly(c1, 'DROP TABLE IF EXISTS exp_occ');
    await quietly(
      c1,
      'CREATE TABLE exp_occ (id int PRIMARY KEY, n int NOT NULL)',
      'INSERT INTO exp_occ VALUES (1, 0)',
    );
    const results: StepResult[] = [];
    results.push(await run(c1, '[A] BEGIN', begin));
    results.push(await run(c2, '[B] BEGIN', begin));
    // スナップショットを取らせるため、両方とも一度読む
    results.push(await run(c1, '[A] 読む', 'SELECT n FROM exp_occ WHERE id = 1'));
    results.push(await run(c2, '[B] 読む', 'SELECT n FROM exp_occ WHERE id = 1'));
    results.push(await run(c1, '[A] 更新', 'UPDATE exp_occ SET n = n + 1 WHERE id = 1'));
    // B の UPDATE は、普通の PostgreSQL では A のロックで待たされる
    const update = run(c2, '[B] 更新', 'UPDATE exp_occ SET n = n + 10 WHERE id = 1');
    await sleep(HOLD_MS);
    results.push(await run(c1, '[A] COMMIT', 'COMMIT'));
    results.push(await update);
    results.push(await run(c2, '[B] COMMIT', 'COMMIT'));
    results.push(await run(c1, '最終: n の値', 'SELECT n FROM exp_occ WHERE id = 1'));
    return results;
  } finally {
    await quietly(c2, 'ROLLBACK');
    await quietly(c1, 'ROLLBACK', 'DROP TABLE IF EXISTS exp_occ');
    await Promise.all([c1.end(), c2.end()]);
  }
}

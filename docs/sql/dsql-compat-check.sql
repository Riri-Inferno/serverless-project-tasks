-- DSQL で通る SQL・通らない SQL を確かめる。何度流してもよい（最後に片付ける）。
-- 実行: pnpm start のあと pnpm db:check
-- 1文ずつ自動コミットで流れる。エラーが出ても止まらずに最後まで進む。

\echo '=== 1. 通るはず: UUID の PK と CHECK 制約 ==='
-- 前回の残りを消す（子を先に。親を先に消すと FK に止められる）
DROP TABLE IF EXISTS compat_child;
DROP TABLE IF EXISTS compat_parent;
CREATE TABLE compat_parent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL CHECK (status IN ('todo', 'doing', 'done'))
);

\echo '=== 2. 弾かれるはず: serial ==='
CREATE TABLE compat_serial (id serial PRIMARY KEY);

\echo '=== 3. 通るはず: 外部キー（DSQL は 2026-08 から対応） ==='
CREATE TABLE compat_child (
  id uuid PRIMARY KEY,
  parent_id uuid REFERENCES compat_parent (id)
);

\echo '=== 4. 弾かれるはず: ENUM 型 ==='
CREATE TYPE compat_status AS ENUM ('todo', 'doing', 'done');

\echo '=== 5. 弾かれるはず: 1トランザクションに DDL が2文 ==='
BEGIN;
CREATE TABLE compat_a (id uuid PRIMARY KEY);
CREATE TABLE compat_b (id uuid PRIMARY KEY);
COMMIT;

\echo '=== 6. 弾かれるはず: DDL と DML を同じトランザクションで ==='
BEGIN;
CREATE TABLE compat_c (id uuid PRIMARY KEY);
INSERT INTO compat_parent (status) VALUES ('todo');
COMMIT;

\echo '=== 7. 弾かれるはず: 同期の CREATE INDEX（DSQL は CREATE INDEX ASYNC） ==='
CREATE INDEX compat_parent_status_idx ON compat_parent (status);

\echo '=== 8. 弾かれるはず: TRUNCATE ==='
TRUNCATE compat_parent;

\echo '=== 片付け ==='
DROP TABLE IF EXISTS compat_child;
DROP TABLE IF EXISTS compat_parent;
DROP TABLE IF EXISTS compat_a;
DROP TABLE IF EXISTS compat_b;
DROP TABLE IF EXISTS compat_c;

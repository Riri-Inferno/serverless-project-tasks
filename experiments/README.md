# 実験: 普通の PostgreSQL と Aurora DSQL の違い

ブログ記事「普通の SQL と Aurora DSQL の違い」で使った実験です。同じ SQL を 3 つの環境に流して比べます。

- 普通の PostgreSQL 16（Docker）
- dsql-emulator 0.3.0（Docker。おまけ）
- Aurora DSQL（AWS）

実験の一覧と、それぞれが公式の移行ガイドのどの項目を確かめるかは `src/experiments.ts` にあります。各実験は `exp_` で始まるテーブル・ロール・スキーマだけを作り、最後に消します。

## 流し方（リポジトリのルートで）

```sh
# 普通の PostgreSQL とエミュレータを起動
docker compose --profile experiments up -d --wait postgres db

pnpm experiments --target pg
pnpm experiments --target emulator

# Aurora DSQL（admin で接続する。AWS の認証情報が必要）
export DSQL_ENDPOINT=<クラスタ ID>.dsql.ap-northeast-1.on.aws
pnpm experiments --target dsql

# まとめて・一部だけ
pnpm experiments --target pg,emulator,dsql --only occ-update,fk-conflict
```

各行の先頭の `+1.52s` は実験を始めてから終わるまでの時間で、行は終わった順に並びます。⏳ は 1 秒以上かかった（ロックで待たされた）ものです。

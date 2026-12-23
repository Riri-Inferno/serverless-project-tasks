# AGENTS.md

本ファイルは AI コーディングアシスタント (Claude Code / Cline / Cursor / Codex CLI / Gemini など) 向けのリポジトリ唯一のコンテキストファイルです。Claude Code は `CLAUDE.md` 経由で本ファイルを読み込みます。

## プロジェクト概要



## 必須要件



## 主要コマンド

```bash
pnpm dev        # ローカル環境を起動（docker compose up --watch）。db → install → migrate → api・web。画面 http://localhost:5173
pnpm start      # 同じ構成を裏で起動（docker compose up -d --wait。保存しても再起動しない）
pnpm stop       # 停止（データはボリュームに残る）
pnpm db:psql    # DB に psql で入る
pnpm db:check   # DSQL で通る・通らない SQL を流して確かめる（docs/sql/dsql-compat-check.sql）
pnpm db:generate # スキーマから SQL を生成し、dsql-lint で DSQL 向けに直す。終了コード 3 は「直したので警告を確認して」の意味
pnpm db:migrate  # マイグレーションを流す（公式アダプタの migrate。1文ずつ別トランザクション）
pnpm lint       # Biome（lint とフォーマットの検査）。lint:fix で自動修正
pnpm typecheck  # 全パッケージの型チェック
pnpm test       # Vitest（apps/api の結合テスト。DB を起動してマイグレーションを流してから）

# ブログ2の実験（experiments/）。普通の PostgreSQL（compose の experiments プロファイル）・エミュレータ・本物の DSQL に同じ SQL を流す
pnpm experiments --target pg,emulator,dsql [--only occ-update,...]   # 詳しくは experiments/README.md

# AWS（apps/infra、CDK）。deploy・destroy・bootstrap は人が実行する。スクリプト名に cdk: を付けているのは、pnpm の組み込みコマンド（pnpm deploy）とぶつかるため
pnpm --filter @spt/web build          # 先に画面をビルドする（CDK が apps/web/dist を S3 に置く）
pnpm --filter @spt/infra cdk:synth       # CloudFormation のテンプレートを作るだけ（AWS には触らない）
pnpm --filter @spt/infra cdk:diff        # 今の AWS との差分を見る（読み取り）
pnpm --filter @spt/infra cdk:deploy      # デプロイ
pnpm --filter @spt/infra cdk:destroy     # 後片付け
```

## ディレクトリ構成

<!-- ものりぽ -->

## 技術スタック



## コーディング規約

- 関数型・宣言型プログラミング優先（クラスは避ける）。ただし CDK の Stack / Construct は、CDK の前提どおりクラスで書く
- 補助動詞を用いた変数名（例: `isLoading`, `hasError`）
- コードコメントはすべて日本語
- 名前付きエクスポートを優先。ただし `vite.config.ts` や `drizzle.config.ts` など、ツールが default export を要求する設定ファイルは default export にする
- フロントエンドのディレクトリ構成は[bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)を参考にする。ただし画面が1つの小さなアプリなので、使わない層まで作らない

## アーキテクチャ

### インフラとか

## テスト




## パッケージ固有のコマンド実行


## デプロイ

- デプロイ先は検証用の AWS アカウント（sandbox）の1環境だけ。本番環境は作らない
- main ブランチへのマージで、GitHub Actions から自動デプロイする（OIDC で AWS に認証）
  - `.github/workflows/ci.yml`: PR で lint・型チェック・結合テスト（dsql-emulator）・`cdk synth`、読み取り専用ロールで `cdk diff` を流して PR にコメントする
  - `.github/workflows/deploy.yml`: main への push で同じ確認のあと `cdk deploy --all`
  - `.github/workflows/destroy.yml`: 手動実行だけ。App と Db のスタックを `cdk destroy` する（GitHubOidc スタックとブートストラップは手元から消す）
  - CI のロールは `ServerlessProjectTasks-GitHubOidc` スタック（手元から 1 回だけデプロイ）。ロール名は固定で、GitHub の Secrets にはアカウント ID（`AWS_ACCOUNT_ID`）だけを入れ、ワークフローの中で ARN を組み立てる
  - 使う Actions はコミットの SHA で固定する
  - 2026-12-23 に AWS の環境を削除した。`ci.yml` の diff ジョブと `deploy.yml` は、Variables の `AWS_ENABLED` が `true` のときだけ動く（今は未設定なのでスキップ）
- CDK変更時は指示がない限りデプロイは実行しない

## Gitコミット規約

- コミットメッセージに `Co-Authored-By` を含めない


## ドキュメント・ルールの保守

新機能の追加、既存仕様の変更、ライブラリの更新など、プロジェクトの構成や規約に影響する作業を行った場合は、以下のルールファイルを確認し、必要に応じて更新する。

確認対象:

- `AGENTS.md` — リポジトリ共通の AI コンテキスト（本ファイル）。`CLAUDE.md` はポインタのため更新不要
- `apps/*/CLAUDE.md`・`packages/*/CLAUDE.md` — アプリ・パッケージ固有のルール

更新が必要なケースの例:

- 新しいコマンドやスクリプトの追加・変更
- 技術スタックの追加・バージョン変更
- アーキテクチャやディレクトリ構成の変更
- コーディング規約の新設・改訂
- テスト戦略やデプロイフローの変更

人間向けのオンボーディング情報 (セットアップ手順、環境変数、トラブルシュート) は `README.md` を第一情報源とする。AGENTS.md からは重複を避け、必要に応じて `README.md` を参照させる。

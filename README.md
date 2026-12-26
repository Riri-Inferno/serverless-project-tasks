<a id="readme-top"></a>

<div align="center">
  <img src="docs/icon.svg" alt="アイコン" width="96" height="96">

  <h1 align="center">serverless-project-tasks</h1>

  <p align="center">
    プロジェクトとタスクを管理するだけの、CloudFront・Lambda・Aurora DSQL のデモ用 Web アプリ
    <br />
    <a href="https://dev.classmethod.jp/articles/serverless-webapp-aurora-dsql-lambda-cdk/"><strong>ブログ記事を読む »</strong></a>
  </p>
</div>

> [!NOTE]
> このリポジトリは DevelopersIO のブログ記事の**付属品**です。記事の検証のために作ったもので、継続的なメンテナンスは予定していません。デプロイ先の環境は、検証のあと 2026-12-23 に削除しました。

<details>
  <summary>目次</summary>
  <ol>
    <li><a href="#このアプリについて">このアプリについて</a></li>
    <li><a href="#構成">構成</a></li>
    <li><a href="#使っている技術">使っている技術</a></li>
    <li><a href="#始め方">始め方</a></li>
    <li><a href="#aws-へのデプロイ">AWS へのデプロイ</a></li>
    <li><a href="#ディレクトリ構成">ディレクトリ構成</a></li>
    <li><a href="#注意事項">注意事項</a></li>
    <li><a href="#ライセンス">ライセンス</a></li>
    <li><a href="#ブログ記事">ブログ記事</a></li>
    <li><a href="#謝辞">謝辞</a></li>
  </ol>
</details>

## このアプリについて

![スクリーンショット](docs/screenshot.png)

サーバーを持たない構成（CloudFront と Lambda）で、データベースに Amazon Aurora DSQL を使った CRUD アプリを試すために作った、タスク管理のページです。

- プロジェクトを作り、その中にタスクを登録します
- タスクには「未着手」「作業中」「完了」の 3 つの状態があります
- プロジェクトとタスクは、どちらも一覧・作成・編集・削除ができます

ログイン機能はありません。

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 構成

![構成図](docs/architecture.png)

<!-- 元の図は docs/architecture.drawio（draw.io で開ける） -->

- 画面は S3 に置いた静的なファイル（SPA）で、CloudFront から配信します
- API は Lambda で動かし、API Gateway を通して CloudFront から呼び出します
- データベースは Aurora DSQL です。API の Lambda と、デプロイのときだけ動くマイグレーション用の Lambda が、IAM 認証でつなぎます
- AWS のリソースはすべて AWS CDK で作ります

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 使っている技術

- [React](https://react.dev/) 19 / TypeScript
- [Vite](https://vite.dev/)
- [TanStack Query](https://tanstack.com/query)
- [Tailwind CSS](https://tailwindcss.com/) v4
- [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
  - [@digital-go-jp/tailwind-theme-plugin](https://www.npmjs.com/package/@digital-go-jp/tailwind-theme-plugin)（デザイントークン）
  - [コードスニペット（React 版）](https://github.com/digital-go-jp/design-system-example-components-react)（ボタン、見出し、リンクなど）
- [Hono](https://hono.dev/)（API）
- [Drizzle ORM](https://orm.drizzle.team/)
  - [Aurora DSQL adapter for Drizzle ORM](https://github.com/awslabs/aurora-dsql-orms/tree/main/node/drizzle)（マイグレーション、衝突時のリトライ）
- [Amazon Aurora DSQL](https://aws.amazon.com/rds/aurora/dsql/)
  - [Aurora DSQL Connector for node-postgres](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/SECTION_program-with-dsql-connector-for-node-postgres.html)（IAM 認証）
- [AWS CDK](https://aws.amazon.com/cdk/)（デプロイ）
- [pnpm](https://pnpm.io/)（ワークスペース）
- [Biome](https://biomejs.dev/)（lint・フォーマット）/ [Vitest](https://vitest.dev/)（テスト）
- [dsql-emulator](https://github.com/Dreamescaper/dsql-emulator)（ローカルの DB。Docker Compose で起動）

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 始め方

### 必要なもの

- Node.js 22.12 以上（Node.js 24 で動作確認）
- pnpm
- Docker（ローカルのデータベースに使います）

### インストールと起動

```sh
git clone https://github.com/Riri-Inferno/serverless-project-tasks.git
cd serverless-project-tasks
pnpm install
pnpm dev
```

`pnpm dev`（中身は `docker compose up --watch`）で、次の順にコンテナが起動します。

1. `db`: データベース（[dsql-emulator](https://github.com/Dreamescaper/dsql-emulator)）
2. `install`: コンテナ用の依存パッケージを入れる
3. `migrate`: マイグレーションを流す
4. `api`・`web`: API（http://localhost:3000/api ）と画面（http://localhost:5173 ）

画面を開けば使えます。API と画面のソースを保存すると、自動で反映されます。止めるときは Ctrl+C、データごと消すときは `docker compose down -v` です。

ローカルでは、Aurora DSQL の代わりに dsql-emulator を Docker で動かします。普通の PostgreSQL では、DSQL で使えない SQL も通ってしまうためです。ただし、エミュレータは本物の DSQL と違うところがあります（`compose.yaml` のコメントと、ブログ記事を参照）。

### よく使うコマンド

```sh
pnpm lint         # Biome（lint とフォーマットの検査）。pnpm lint:fix で自動修正
pnpm typecheck    # 型チェック
pnpm test         # API の結合テスト（pnpm dev か pnpm start で DB を起動しておく）
pnpm db:generate  # スキーマ（packages/db/src/schema.ts）からマイグレーションの SQL を作る
pnpm db:migrate   # マイグレーションを流す
pnpm db:psql      # DB に psql で入る
```

### 環境変数

`pnpm dev` で動かすときは、`compose.yaml` で設定済みなので何もしなくて大丈夫です。

| 変数 | 使う場所 | 内容 |
| --- | --- | --- |
| `DATABASE_URL` | ローカル（API・マイグレーション・テスト） | エミュレータへの接続文字列。あれば、ローカルのエミュレータにつなぐ |
| `DSQL_ENDPOINT` | AWS（Lambda）。CDK が設定する | Aurora DSQL のエンドポイント。`DATABASE_URL` がないとき、こちらに IAM 認証でつなぐ |
| `DSQL_USER` | AWS（Lambda）。CDK が設定する | DB ユーザー。API は `api`（読み書きだけ）、マイグレーションは `admin` |
| `APP_VERSION` | AWS（Lambda）。CDK が設定する | コミットの SHA（`/api/health` で返す） |

コンテナを使わずに Mac で直接 `pnpm --filter @spt/api dev` などを動かすときは、`apps/api/.env.example` と `packages/db/.env.example` を `.env` にコピーしてください。

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## AWS へのデプロイ

AWS CDK でデプロイします。最初の準備だけ手元から行い、そのあとは GitHub Actions が自動でデプロイします（AWS への認証は OIDC）。

- PR を出すと、lint・型チェック・テスト（dsql-emulator に対する結合テスト）と `cdk diff` が流れ、差分が PR にコメントされます
- main にマージすると、同じ確認のあと `cdk deploy` が流れます

> [!IMPORTANT]
> 2026-12-23 に AWS の環境を削除しました。AWS を使うジョブ（PR の `cdk diff` と、main への push の `cdk deploy`）は、リポジトリの Variables の `AWS_ENABLED` が `true` のときだけ動きます。今は設定していないので、どちらもスキップされます（スキップされたジョブは、必須チェックとしては通った扱いになるので、PR はマージできます）。
> もう一度デプロイするときは、下の「最初の準備」をやり直してから、Variables に `AWS_ENABLED` = `true` を登録してください。

![CI/CD の流れ](docs/cicd.png)

<!-- 元の図は docs/cicd.drawio（draw.io で開ける） -->

### 最初の準備（手元から 1 回だけ）

```sh
# 前提：AWS CLI v2 と、デプロイ先のアカウントの認証情報（東京リージョン）
cd apps/infra

# 1. CDK のブートストラップ（アカウントとリージョンごとに 1 回）
pnpm exec cdk bootstrap aws://<アカウント ID>/ap-northeast-1

# 2. GitHub Actions 用の OIDC プロバイダとロールを作る
pnpm exec cdk deploy ServerlessProjectTasks-GitHubOidc
```

デプロイ先のアカウント ID を、GitHub のリポジトリの Secrets に `AWS_ACCOUNT_ID` として登録します（ロールの名前は固定なので、ワークフローの中で ARN を組み立てます）。あわせて、Variables に `AWS_ENABLED` = `true` を登録します（AWS を使うジョブはこの変数があるときだけ動きます）。フォークして使う場合は、`apps/infra/src/stacks/github-oidc-stack.ts` のリポジトリ名と ID を自分のものに書き換えてください。

### 手元からデプロイする場合

```sh
pnpm --filter @spt/web build                          # 先に画面をビルドする
pnpm --filter @spt/infra exec cdk deploy --all
```

### 後片付け（元に戻せません）

GitHub Actions の `destroy` ワークフロー（手動実行。main を選んで実行）で、アプリと DB のスタックを消せます。手元から消す場合は次のとおりです。

```sh
pnpm --filter @spt/web build
pnpm --filter @spt/infra exec cdk destroy ServerlessProjectTasks-App ServerlessProjectTasks-Db
```

GitHub Actions 用のロール（`ServerlessProjectTasks-GitHubOidc`）は、ワークフロー自身が使っているので手元から消します。ブートストラップで作られた `CDKToolkit` スタックは `cdk destroy` では消えません。不要なら CloudFormation から削除し、残る S3 バケット（バージョニングが有効）もバージョンごと空にして削除してください。消したあとは、Variables の `AWS_ENABLED` を削除します。

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## ディレクトリ構成

```
apps/
├── api/          # API（Hono）。ローカルは Node のサーバー、AWS は Lambda で動かす
├── web/          # 画面（React・TanStack Query・Tailwind CSS）
│   └── src/components/dads/  # デジタル庁デザインシステムのコードスニペット（コピー）
└── infra/        # AWS のリソース（CDK）。DB・アプリ・GitHub Actions 用のロールの 3 スタック
packages/
└── db/           # データベースのスキーマ、接続、マイグレーション（drizzle/）
experiments/      # ブログ記事用の実験（普通の PostgreSQL と Aurora DSQL の比較）
.github/workflows/
├── ci.yml        # PR: lint・型チェック・テスト・cdk diff
├── deploy.yml    # main への push: cdk deploy とデプロイ後の確認
└── destroy.yml   # 手動実行: アプリと DB のスタックを cdk destroy
compose.yaml      # ローカルの開発環境
```

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 注意事項

- ログイン機能がないため、デプロイ中は URL を知っている人なら誰でもデータを書き換えられます。個人情報や大切なデータは入れないでください
- このコードを使って AWS にデプロイすると、料金がかかります。試し終わったら、後片付けの手順でリソースを削除してください

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## ライセンス

- このリポジトリのコード：MIT License（[LICENSE](LICENSE)）
- `apps/web/src/components/dads/` 以下：[デジタル庁デザインシステム コードスニペット（React 版）](https://github.com/digital-go-jp/design-system-example-components-react)をコピーしたものです。MIT License
- ローカルの DB に使う [dsql-emulator](https://github.com/Dreamescaper/dsql-emulator) は第三者製のコンテナイメージで、このリポジトリには含めていません（MIT License）

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## ブログ記事

- [VPC不要。Aurora DSQLとLambdaを使ったサーバーレスWebアプリをCDKでデプロイしてみた](https://dev.classmethod.jp/articles/serverless-webapp-aurora-dsql-lambda-cdk/)
- [Aurora DSQLは普通のPostgreSQLと何が違う？同じSQLを流して比べてみた](https://dev.classmethod.jp/articles/aurora-dsql-vs-postgresql/)（`experiments/` の実験の解説）

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 謝辞

- [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
- [dsql-emulator](https://github.com/Dreamescaper/dsql-emulator)
- [Best-README-Template](https://github.com/othneildrew/Best-README-Template)（この README の構成の参考）

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

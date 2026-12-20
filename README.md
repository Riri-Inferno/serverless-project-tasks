<a id="readme-top"></a>

<div align="center">
  <img src="docs/icon.svg" alt="アイコン" width="96" height="96">

  <h1 align="center">serverless-project-tasks</h1>

  <p align="center">
    プロジェクトとタスクを管理するだけの、CloudFront・Lambda・Aurora DSQL のデモ用 Web アプリ
    <br />
    <!-- ブログ記事を公開したら、下の行のコメントを外してリンク先を入れる -->
    <!-- <a href="https://dev.classmethod.jp/articles/XXXX/"><strong>ブログ記事を読む »</strong></a> -->
  </p>
</div>

> [!NOTE]
> このリポジトリは DevelopersIO のブログ記事の**付属品**です。記事の検証のために作ったもので、継続的なメンテナンスは予定していません。デプロイ先の環境は、検証のあとに削除します。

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

<!-- スクリーンショットを docs/screenshot.png に置いたら、下の行のコメントを外す -->
<!-- ![スクリーンショット](docs/screenshot.png) -->

サーバーを持たない構成（CloudFront と Lambda）で、データベースに Amazon Aurora DSQL を使った CRUD アプリを試すために作った、タスク管理のページです。

- プロジェクトを作り、その中にタスクを登録します
- タスクには「未着手」「作業中」「完了」の 3 つの状態があります
- プロジェクトとタスクは、どちらも一覧・作成・編集・削除ができます

ログイン機能はありません。

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 構成

```
ブラウザ ─→ CloudFront ─┬─ /*     → S3（画面）
                        └─ /api/* → API Gateway → Lambda（API）→ Aurora DSQL
```

- 画面は S3 に置いた静的なファイル（SPA）で、CloudFront から配信します
- API は Lambda で動かし、API Gateway を通して CloudFront から呼び出します
- データベースは Aurora DSQL です。PostgreSQL 互換ですが、外部キーなど一部の機能が使えないため、テーブル同士の整合性はアプリ側で守っています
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

<!-- TODO: アプリができたら、実際のコマンドに合わせて書き直す -->

```sh
git clone https://github.com/Riri-Inferno/serverless-project-tasks.git
cd serverless-project-tasks
pnpm install
```

ローカルでは、Aurora DSQL の代わりに [dsql-emulator](https://github.com/Dreamescaper/dsql-emulator) を Docker で動かします。普通の PostgreSQL では、DSQL で使えない SQL も通ってしまうためです。

### 環境変数

<!-- TODO: アプリができたら書く -->

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## AWS へのデプロイ

AWS CDK でデプロイします。最初の準備だけ手元から行い、そのあとは GitHub Actions が自動でデプロイします（AWS への認証は OIDC）。

- PR を出すと、lint・型チェック・テスト（dsql-emulator に対する結合テスト）と `cdk diff` が流れ、差分が PR にコメントされます
- main にマージすると、同じ確認のあと `cdk deploy` が流れます

### 最初の準備（手元から 1 回だけ）

```sh
# 前提：AWS CLI v2 と、デプロイ先のアカウントの認証情報（東京リージョン）
cd apps/infra

# 1. CDK のブートストラップ（アカウントとリージョンごとに 1 回）
pnpm exec cdk bootstrap aws://<アカウント ID>/ap-northeast-1

# 2. GitHub Actions 用の OIDC プロバイダとロールを作る
pnpm exec cdk deploy ServerlessProjectTasks-GitHubOidc
```

2 の出力の `DeployRoleArn` と `DiffRoleArn` を、GitHub のリポジトリの Secrets に `AWS_DEPLOY_ROLE_ARN` と `AWS_DIFF_ROLE_ARN` として登録します。フォークして使う場合は、`apps/infra/src/stacks/github-oidc-stack.ts` のリポジトリ名と ID を自分のものに書き換えてください。

### 手元からデプロイする場合

```sh
pnpm --filter @spt/web build                          # 先に画面をビルドする
pnpm --filter @spt/infra exec cdk deploy --all
```

### 後片付け（元に戻せません）

```sh
pnpm --filter @spt/web build
pnpm --filter @spt/infra exec cdk destroy --all
```

ブートストラップで作られた `CDKToolkit` スタックは残ります。不要なら CloudFormation から削除し、S3 バケットも空にして削除してください。

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## ディレクトリ構成

<!-- TODO: アプリができたら、実際の構成に合わせて書き直す -->

```
apps/
├── api/        # API（Hono。Lambda で動かす）
├── web/        # 画面（React）
└── infra/      # AWS のリソース（CDK）
packages/
└── db/         # データベースのスキーマ、接続、マイグレーション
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

<!-- 公開したらリンクを入れる -->

- （公開後に追加）サーバーレス構成の Web ページを作ってみた
- （公開後に追加）普通の SQL と Aurora DSQL の違い

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

## 謝辞

- [デジタル庁デザインシステム](https://design.digital.go.jp/dads/)
- [dsql-emulator](https://github.com/Dreamescaper/dsql-emulator)
- [Best-README-Template](https://github.com/othneildrew/Best-README-Template)（この README の構成の参考）

<p align="right">(<a href="#readme-top">トップへ戻る</a>)</p>

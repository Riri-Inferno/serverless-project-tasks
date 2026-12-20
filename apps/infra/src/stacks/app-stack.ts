import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  aws_certificatemanager as acm,
  aws_apigatewayv2 as apigw,
  aws_apigatewayv2_integrations as apigwIntegrations,
  CfnOutput,
  aws_cloudfront as cloudfront,
  Duration,
  type aws_dsql as dsql,
  Fn,
  aws_iam as iam,
  aws_lambda as lambda,
  aws_logs as logs,
  aws_lambda_nodejs as nodejs,
  aws_cloudfront_origins as origins,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_s3 as s3,
  aws_s3_deployment as s3deploy,
  triggers,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';

const repoRoot = path.resolve(import.meta.dirname, '../../../..');

// API の Lambda が DSQL につなぐときの DB ユーザー（読み書きだけ）。マイグレーション用の Lambda が作る
const API_DB_USER = 'api';

type AppStackProps = StackProps & { cluster: dsql.CfnCluster };

export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);
    const { cluster } = props;

    const lambdaDefaults = {
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      bundling: {
        // esbuild で手元でまとめる（Docker は使わない）
        forceDockerBundling: false,
        // AWS SDK も同梱する。既定では Lambda の実行環境にあるものを使うが、
        // DSQL のトークン署名（@aws-sdk/dsql-signer）が入っている保証がないため
        externalModules: [],
      },
      depsLockFilePath: path.join(repoRoot, 'pnpm-lock.yaml'),
      projectRoot: repoRoot,
    } satisfies Partial<nodejs.NodejsFunctionProps>;

    // ---- API（Hono）----
    // ロールは関数と別に作る。マイグレーション用の Lambda がこのロールの ARN を DB ユーザーにひも付けるが、
    // 関数そのものはマイグレーションの後にデプロイするので、ロールだけ先に作れるようにする
    const apiRole = new iam.Role(this, 'ApiFunctionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });
    // 専用の DB ユーザーで接続する権限だけを持たせる（admin では接続できない）
    apiRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['dsql:DbConnect'],
        resources: [cluster.attrResourceArn],
      }),
    );
    const apiFunction = new nodejs.NodejsFunction(this, 'ApiFunction', {
      ...lambdaDefaults,
      role: apiRole,
      entry: path.join(repoRoot, 'apps/api/src/lambda.ts'),
      memorySize: 512,
      timeout: Duration.seconds(10),
      environment: {
        DSQL_ENDPOINT: cluster.attrEndpoint,
        DSQL_USER: API_DB_USER,
        // どのコミットが動いているか（GitHub Actions では GITHUB_SHA が入る）
        APP_VERSION: process.env.GITHUB_SHA ?? 'local',
      },
      logGroup: new logs.LogGroup(this, 'ApiLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    // ---- マイグレーション（デプロイのたびに1回だけ実行。失敗したらデプロイも止まる）----
    const migrateFunction = new nodejs.NodejsFunction(this, 'MigrateFunction', {
      ...lambdaDefaults,
      entry: path.join(import.meta.dirname, '../lambda/migrate.ts'),
      memorySize: 256,
      // CREATE INDEX ASYNC などの完了を待つので長めにする
      timeout: Duration.minutes(5),
      environment: {
        DSQL_ENDPOINT: cluster.attrEndpoint,
        DSQL_USER: 'admin',
        API_DB_USER,
        API_ROLE_ARN: apiRole.roleArn,
      },
      bundling: {
        ...lambdaDefaults.bundling,
        // マイグレーションの SQL を Lambda のパッケージに同梱する
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (inputDir, outputDir) => [
            `cp -R "${inputDir}/packages/db/drizzle" "${outputDir}/drizzle"`,
          ],
        },
      },
      logGroup: new logs.LogGroup(this, 'MigrateLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    // admin で接続できるのは、このマイグレーション用の Lambda だけ
    migrateFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['dsql:DbConnectAdmin'],
        resources: [cluster.attrResourceArn],
      }),
    );
    // API より先にマイグレーションを流す。SQL（＝ Lambda のパッケージ）が変わったときに実行される
    new triggers.Trigger(this, 'MigrateTrigger', {
      handler: migrateFunction,
      executeBefore: [apiFunction],
      executeOnHandlerChange: true,
      timeout: Duration.minutes(5),
    });

    // ---- API Gateway（HTTP API）----
    const httpApi = new apigw.HttpApi(this, 'HttpApi', {
      defaultIntegration: new apigwIntegrations.HttpLambdaIntegration(
        'ApiIntegration',
        apiFunction,
      ),
    });

    // ---- 画面（S3 + CloudFront）----
    const bucket = new s3.Bucket(this, 'WebBucket', {
      // 直接は公開せず、CloudFront からだけ読めるようにする
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // 独自ドメイン（任意）。DOMAIN_NAME と CERTIFICATE_ARN の両方があるときだけ付ける。
    // 証明書は us-east-1 の ACM に手で作ったもの（CloudFront は us-east-1 の証明書しか使えない）。
    // 証明書を付けると、CloudFront は SNI で HTTPS を返す（Security Hub の CloudFront.7・CloudFront.8）
    const domainName = process.env.DOMAIN_NAME;
    const certificateArn = process.env.CERTIFICATE_ARN;
    const hasCustomDomain = Boolean(domainName && certificateArn);
    const customDomain =
      hasCustomDomain && domainName && certificateArn
        ? {
            domainNames: [domainName],
            certificate: acm.Certificate.fromCertificateArn(this, 'Certificate', certificateArn),
          }
        : {};

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      ...customDomain,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        // /api/* は API Gateway に転送する。キャッシュはしない
        '/api/*': {
          origin: new origins.HttpOrigin(Fn.select(2, Fn.split('/', httpApi.apiEndpoint))),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
    });

    // 画面のビルド結果（apps/web/dist）を S3 に置き、CloudFront のキャッシュを消す
    const webDist = path.join(repoRoot, 'apps/web/dist');
    if (!existsSync(webDist)) {
      throw new Error(
        'apps/web/dist がありません。先に pnpm --filter @spt/web build を実行してください',
      );
    }
    new s3deploy.BucketDeployment(this, 'WebDeployment', {
      sources: [s3deploy.Source.asset(webDist)],
      destinationBucket: bucket,
      distribution,
    });

    new CfnOutput(this, 'Url', {
      value: `https://${hasCustomDomain ? domainName : distribution.distributionDomainName}`,
    });
  }
}

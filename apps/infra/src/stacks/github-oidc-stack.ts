import { CfnOutput, aws_iam as iam, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

// GitHub Actions から AWS に入るための OIDC プロバイダとロール。
// CI が使うロールを CI からは作れないので、このスタックだけは手元から 1 回デプロイする。

// GitHub のリポジトリ。2026-07-15 より後に作ったリポジトリの OIDC トークンの sub は、
// 名前だけでなく変わらない ID が入る（名前の使い回しによる乗っ取りを防ぐため）
const OWNER = 'Riri-Inferno';
const OWNER_ID = '183237536';
const REPO = 'serverless-project-tasks';
const REPO_ID = '1504093743';
const subject = (suffix: string) => `repo:${OWNER}@${OWNER_ID}/${REPO}@${REPO_ID}:${suffix}`;

export class GitHubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const provider = new iam.OidcProviderNative(this, 'GitHubOidcProvider', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    const principalFor = (sub: string) =>
      new iam.OpenIdConnectPrincipal(provider, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': sub,
        },
      });

    // CDK のブートストラップが作ったロール（cdk-hnb659fds-*）
    const bootstrapRoleArn = (name: string) =>
      `arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-${name}-role-${this.account}-${this.region}`;

    // main へのマージでデプロイするロール。権限はブートストラップのロールを引き受けることだけで、
    // 実際の作成・更新はそのロール（CloudFormation）がやる
    const deployRole = new iam.Role(this, 'DeployRole', {
      roleName: 'serverless-project-tasks-github-deploy',
      assumedBy: principalFor(subject('ref:refs/heads/main')),
      description: 'cdk deploy from GitHub Actions (main branch)', // IAM の説明文は英数字しか使えない
    });
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
          bootstrapRoleArn,
        ),
      }),
    );

    // PR で cdk diff を出すロール。読み取りだけ（スタックのテンプレートを読む）
    const diffRole = new iam.Role(this, 'DiffRole', {
      roleName: 'serverless-project-tasks-github-diff',
      assumedBy: principalFor(subject('pull_request')),
      description: 'Read-only cdk diff from GitHub Actions (pull requests)',
    });
    diffRole.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          'cloudformation:DescribeStacks',
          'cloudformation:GetTemplate',
          'cloudformation:ListStacks',
          'cloudformation:ListStackResources',
        ],
        resources: ['*'],
      }),
    );
    diffRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [
          `arn:${this.partition}:ssm:${this.region}:${this.account}:parameter/cdk-bootstrap/hnb659fds/version`,
        ],
      }),
    );
    diffRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [bootstrapRoleArn('lookup')],
      }),
    );

    // 確認用。ワークフローはロール名（固定）とアカウント ID（GitHub の Secrets）から ARN を組み立てる
    new CfnOutput(this, 'DeployRoleArn', { value: deployRole.roleArn });
    new CfnOutput(this, 'DiffRoleArn', { value: diffRole.roleArn });
  }
}

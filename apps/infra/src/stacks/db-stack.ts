import { aws_dsql as dsql, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

// Aurora DSQL のクラスタ。CDK には手書きの便利なクラス（L2）がまだないので、L1（CfnCluster）を使う
export class DbStack extends Stack {
  readonly cluster: dsql.CfnCluster;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    this.cluster = new dsql.CfnCluster(this, 'Cluster', {
      // 検証用なので、cdk destroy で消せるようにしておく
      deletionProtectionEnabled: false,
      tags: [{ key: 'Name', value: 'serverless-project-tasks' }],
    });
    this.cluster.applyRemovalPolicy(RemovalPolicy.DESTROY);
  }
}

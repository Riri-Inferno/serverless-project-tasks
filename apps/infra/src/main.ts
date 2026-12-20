import { App } from 'aws-cdk-lib';
import { AppStack } from './stacks/app-stack.ts';
import { DbStack } from './stacks/db-stack.ts';

// デプロイ先は検証用の sandbox アカウントの東京リージョンだけ。アカウントは実行時の認証情報から決まる
const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' };

const db = new DbStack(app, 'ServerlessProjectTasks-Db', { env });
new AppStack(app, 'ServerlessProjectTasks-App', { env, cluster: db.cluster });

import { parseArgs } from 'node:util';
import { connect, type Target, targetLabels, targets } from './connect.ts';
import { experiments } from './experiments.ts';

// 使い方（リポジトリのルートで）:
//   pnpm experiments --target pg            普通の PostgreSQL に全部流す
//   pnpm experiments --target dsql --only occ-update,fk-conflict
//   pnpm experiments --target pg,emulator,dsql
const { values } = parseArgs({
  // pnpm 経由だと区切りの -- がそのまま届くので外す
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    target: { type: 'string', default: 'pg' },
    only: { type: 'string' },
  },
});

const selectedTargets = (values.target ?? 'pg').split(',') as Target[];
for (const t of selectedTargets) {
  if (!targets.includes(t)) throw new Error(`--target は ${targets.join(' / ')} のどれか: ${t}`);
}
const only = values.only?.split(',');
const selected = only ? experiments.filter((e) => only.includes(e.id)) : experiments;
if (selected.length === 0) throw new Error(`該当する実験がありません: ${values.only}`);

// 1 秒以上かかったものは「待たされた」と分かるように時間を出す
const formatMs = (ms: number) => (ms >= 1000 ? ` ⏳ ${(ms / 1000).toFixed(1)} 秒` : '');

console.log(`実行日時: ${new Date().toISOString()}`);
for (const target of selectedTargets) {
  console.log(`\n==================== ${targetLabels[target]} ====================`);
  for (const experiment of selected) {
    console.log(`\n## ${experiment.id}: ${experiment.title}`);
    console.log(`   公式: ${experiment.official}`);
    try {
      const results = await experiment.run(() => connect(target));
      // 2 本の接続を使う実験では、書いた順ではなく「終わった順」に並べる（待たされたかが分かるように）
      const sorted = [...results].sort((a, b) => a.endedAt - b.endedAt);
      const startedAt = (sorted[0]?.endedAt ?? 0) - (sorted[0]?.ms ?? 0);
      for (const r of sorted) {
        const at = `+${((r.endedAt - startedAt) / 1000).toFixed(2)}s`;
        console.log(`   ${at} ${r.ok ? '✅' : '❌'} ${r.label}: ${r.detail}${formatMs(r.ms)}`);
      }
    } catch (err) {
      console.log(
        `   ⚠️ 実験を流せませんでした: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}

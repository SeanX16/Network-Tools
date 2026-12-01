// 在项目根目录构建后运行；--unit 不读取私人 HAR 和媒体样本。
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const tests = ['selection', 'candidate-task'];
if (!process.argv.includes('--unit')) tests.push('cache', 'captured', 'previous-pair', 'regression');
function execute(args) {
  const result = spawnSync(process.execPath, args, {cwd:root, stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
for (const file of ['xhs-quality-preview.js', 'xhs-quality-candidates.js']) execute(['--check', `outputs/${file}`]);
for (const name of tests) execute([`tests/video-save/${name}.cjs`]);
console.log(`PASS ${tests.length} suites; local validation only, no iPhone Photos test.`);

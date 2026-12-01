// 在项目根目录构建后运行；--unit 不读取私人 HAR 和媒体样本。
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const tests = ['selection', 'candidate-task', 'modes'];
function execute(args, mode='quality') {
  const result = spawnSync(process.execPath, args, {cwd:root, stdio:'inherit',env:{...process.env,XHS_SAVE_MODE:mode}});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
for (const file of ['xhs-quality-preview.js', 'xhs-space-preview.js', 'xhs-quality-candidates.js']) execute(['--check', `outputs/${file}`]);
for (const name of tests) execute([`tests/video-save/${name}.cjs`]);
if (!process.argv.includes('--unit')) for (const mode of ['quality','space'])
  for (const name of ['cache','captured','previous-pair','regression']) execute([`tests/video-save/${name}.cjs`],mode);
if (!process.argv.includes('--unit')) execute(['tests/video-save/full-candidates.cjs']);
console.log('PASS both modes; local validation only, no iPhone Photos test.');

// Use npm's own CLI path instead of a shell, including on Windows.
const { spawnSync } = require('node:child_process');
const { scripts } = require('../package.json');
const { resolve } = require('node:path');
const npm = process.env.npm_execpath;
if (!npm) throw Error('Run npm run verify:hub from the project directory.');
const checks = [
  'typecheck:ui',
  'build',
  ...Object.keys(scripts).filter((name) => /^test:hub(?:-|$)/.test(name)),
  'contrast:hub',
  'check:hub',
];
const start = Date.now();
for (const [index, check] of checks.entries()) {
  console.log('\n[' + (index + 1) + '/' + checks.length + '] ' + check);
  const result = spawnSync(process.execPath, [npm, 'run', check], {
    cwd: resolve(__dirname, '..'),
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error('FAILED ' + check);
    process.exit(result.status ?? 1);
  }
}
console.log('PASS ' + checks.length + ' checks in ' + Math.round((Date.now() - start) / 1000) + 's');

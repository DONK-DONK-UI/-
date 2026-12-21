'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, '../verification');
const steps = [
  ['npm-ci', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline']],
  ['build', ['run', 'build']],
  ['unit', ['test']],
  ['browser', ['run', 'test:browser']],
  ['review-browser', ['run', 'test:review']],
  ['visual-pages', ['run', 'test:visual']],
];

async function run(name, args) {
  const startedAt = new Date().toISOString();
  const log = fs.createWriteStream(path.join(output, name + '.log'));
  log.write('Command: npm ' + args.join(' ') + '\nStarted: ' + startedAt + '\n');
  const env = { ...process.env, SUNSHINE_TEST_ARTIFACTS: path.join(output, 'screenshots') };
  delete env.SUNSHINE_REVIEW_CASES;
  delete env.SUNSHINE_STORAGE_DEBUG;
  const child = process.platform === 'win32'
    ? spawn('npm ' + args.join(' '), { cwd: root, env, shell: true, windowsHide: true })
    : spawn('npm', args, { cwd: root, env });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { log.write(chunk); process.stdout.write(chunk); });
  const exitCode = await new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
  const endedAt = new Date().toISOString();
  await new Promise((resolve) => log.end('\nExit code: ' + exitCode + '\nEnded: ' + endedAt + '\n', resolve));
  return { command: 'npm ' + args.join(' '), exitCode, startedAt, endedAt, log: name + '.log' };
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const npmVersion = process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm --version'], { encoding: 'utf8', windowsHide: true }).trim()
    : execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
  const environment = {
    date: new Date().toISOString(), platform: process.platform, release: os.release(), arch: process.arch,
    node: process.version, npm: npmVersion,
    browser: process.env.SUNSHINE_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium'),
    businessApis: 'isolated fixtures; no real backend or payment', viewportSizes: ['1280x900', '390x844', '375x667'],
  };
  fs.writeFileSync(path.join(output, 'environment.json'), JSON.stringify(environment, null, 2) + '\n');
  const results = [];
  for (const [name, args] of steps) {
    console.log('\nRunning: npm ' + args.join(' '));
    const result = await run(name, args);
    results.push(result);
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ completed: results.length === steps.length, passed: results.length === steps.length && results.every((item) => item.exitCode === 0), results }, null, 2) + '\n');
    if (result.exitCode !== 0) { process.exitCode = 1; return; }
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });

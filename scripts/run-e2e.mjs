import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDir, '..');
const sourceTests = join(repositoryRoot, 'apps', 'web', 'e2e');
const runtimeDir = mkdtempSync(join(tmpdir(), 'teamforge-playwright-'));
const playwrightVersion = '1.65.2';
const packageName = `@playwright/test@${playwrightVersion}`;
const windows = process.platform === 'win32';
const npmCommand = windows ? 'npm.cmd' : 'npm';
const playwrightCommand = join(runtimeDir, 'node_modules', '.bin', windows ? 'playwright.cmd' : 'playwright');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? runtimeDir,
    env: options.env ?? process.env,
    stdio: 'inherit',
    shell: windows && command.endsWith('.cmd'),
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? 'no exit status'}): ${command} ${args.join(' ')}`);
  }
}

try {
  console.log(`Installing isolated Playwright runtime (${packageName})...`);
  run(npmCommand, [
    'install',
    '--prefix', runtimeDir,
    '--no-save',
    '--no-package-lock',
    '--no-audit',
    '--no-fund',
    packageName,
  ], { cwd: repositoryRoot });

  cpSync(sourceTests, join(runtimeDir, 'e2e'), { recursive: true });
  writeFileSync(
    join(runtimeDir, 'playwright.config.cjs'),
    [
      'module.exports = {',
      "  testDir: './e2e',",
      '  timeout: 60_000,',
      '  expect: { timeout: 12_000 },',
      "  reporter: 'list',",
      "  outputDir: './test-results',",
      '  use: {',
      "    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:8080',",
      "    trace: 'retain-on-failure',",
      '  },',
      '  workers: process.env.CI ? 1 : undefined,',
      '};',
      '',
    ].join('\n'),
    'utf8',
  );

  const installArgs = process.env.CI === 'true' && process.platform === 'linux'
    ? ['install', '--with-deps', 'chromium']
    : ['install', 'chromium'];
  run(playwrightCommand, installArgs);
  run(playwrightCommand, ['test', '--config', join(runtimeDir, 'playwright.config.cjs'), ...process.argv.slice(2)]);
} finally {
  const generatedResults = join(runtimeDir, 'test-results');
  if (existsSync(generatedResults)) {
    const retainedResults = join(repositoryRoot, 'test-results', 'teamforge');
    mkdirSync(retainedResults, { recursive: true });
    cpSync(generatedResults, retainedResults, { recursive: true, force: true });
    console.log(`Playwright artifacts copied to ${retainedResults}`);
  }
  rmSync(runtimeDir, { recursive: true, force: true });
}

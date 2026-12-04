import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

export default async function globalSetup() {
  const output = execFileSync('npx', ['tsx', 'scripts/e2e-account.ts', 'create'], {
    encoding: 'utf8',
  });
  const account = JSON.parse(output.trim().split('\n').at(-1) || '{}');
  mkdirSync('.tmp', { recursive: true });
  writeFileSync('.tmp/e2e-account.json', JSON.stringify(account));
}

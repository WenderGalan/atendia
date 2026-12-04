import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export default async function globalTeardown() {
  try {
    const account = JSON.parse(readFileSync('.tmp/e2e-account.json', 'utf8'));
    if (account.login)
      execFileSync('npx', ['tsx', 'scripts/e2e-account.ts', 'delete', account.login], {
        encoding: 'utf8',
      });
  } catch {}
}

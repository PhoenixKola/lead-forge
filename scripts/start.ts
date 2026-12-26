import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../server/config.ts';

function newestChange(target: string): number {
  const stat = fs.statSync(target, { throwIfNoEntry: false });
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.mtimeMs;
  return Math.max(0, ...fs.readdirSync(target).map((name) => newestChange(path.join(target, name))));
}

const built = newestChange(path.join(config.webDir, 'index.html'));
const sources = ['web/src', 'web/index.html', 'web/public', 'shared', 'package-lock.json'].map((entry) =>
  path.join(ROOT, entry),
);
if (built < Math.max(...sources.map(newestChange))) {
  console.log('Building the interface…');
  const { buildWeb } = await import('./build.ts');
  await buildWeb('warn');
}

if (spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 15_000 }).status === 0) {
  const up = spawnSync('docker', ['compose', 'up', '-d', 'scraper'], { cwd: ROOT, stdio: 'inherit' });
  if (up.status !== 0)
    console.warn('The scraper could not be started. Everything except Discover will work.');
} else {
  console.warn(
    'Docker is not running, so Discover will be offline. Start Docker Desktop, then: npm run scraper:start',
  );
}

await import('../server/index.ts');

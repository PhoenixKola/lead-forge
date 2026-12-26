import { spawn } from 'node:child_process';
import path from 'node:path';
import { createServer } from 'vite';
import { ROOT } from '../server/config.ts';

const api = spawn(
  process.execPath,
  ['--watch', '--disable-warning=ExperimentalWarning', path.join(ROOT, 'server', 'index.ts')],
  { cwd: ROOT, stdio: 'inherit' },
);
const web = await createServer({ configFile: path.join(ROOT, 'vite.config.ts') });
await web.listen();
web.printUrls();

process.on('SIGINT', async () => {
  api.kill();
  await web.close();
  process.exit(0);
});

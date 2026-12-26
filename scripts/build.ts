import path from 'node:path';
import { build, type LogLevel } from 'vite';
import { ROOT } from '../server/config.ts';

export const buildWeb = (logLevel: LogLevel = 'info') =>
  build({ configFile: path.join(ROOT, 'vite.config.ts'), logLevel });

if (import.meta.main) await buildWeb();

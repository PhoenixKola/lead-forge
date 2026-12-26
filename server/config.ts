import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  version: '2.0.0',
  host: '127.0.0.1',
  port: Number(process.env.PORT || 4173),
  scraperUrl: (process.env.SCRAPER_URL || 'http://127.0.0.1:8081').replace(/\/$/, ''),
  scraperContainer: process.env.SCRAPER_CONTAINER || 'leadforge-scraper',
  dataDir: process.env.LEADFORGE_DATA_DIR || path.join(ROOT, 'data'),
  webDir: path.join(ROOT, 'web', 'dist'),
};

export type Config = typeof config;

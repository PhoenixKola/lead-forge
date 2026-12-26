import fs from 'node:fs/promises';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Config } from './config.ts';
import { Database } from './db/database.ts';
import { BatchRepository } from './discovery/batches.ts';
import { DuplicateQueue } from './discovery/duplicates.ts';
import { DiscoveryEngine } from './discovery/engine.ts';
import { Importer } from './discovery/importer.ts';
import { discoveryRoutes } from './discovery/routes.ts';
import { GosomScraper, type Scraper } from './discovery/scraper-client.ts';
import { LeadRepository } from './leads/repository.ts';
import { leadRoutes } from './leads/routes.ts';
import { HttpError } from './lib/errors.ts';
import { EventBus } from './lib/events.ts';
import { localOnly } from './lib/security.ts';
import { Backups } from './system/backups.ts';
import { Library } from './system/library.ts';
import { systemRoutes } from './system/routes.ts';
import { Stats } from './system/stats.ts';

export function createApp(
  config: Config,
  db = new Database(path.join(config.dataDir, 'leadforge.db')),
  scraper: Scraper = new GosomScraper(config.scraperUrl, config.scraperContainer),
) {
  const events = new EventBus();
  const leads = new LeadRepository(db);
  const batches = new BatchRepository(db);
  const duplicates = new DuplicateQueue(db, leads);
  const importer = new Importer(db, leads);
  const engine = new DiscoveryEngine({ batches, importer, leads, scraper, events });

  const api = new Hono()
    .route(
      '/',
      systemRoutes({
        stats: new Stats(db, leads, duplicates),
        library: new Library(db),
        backups: new Backups(db, config.dataDir),
        leads,
        scraper,
        events,
      }),
    )
    .route('/leads', leadRoutes(leads, events))
    .route('/discovery', discoveryRoutes(engine, batches, duplicates, events))
    .all('*', () => {
      throw new HttpError(404, 'Not found');
    });

  const app = new Hono();
  app.use(localOnly);
  app.use('/api/*', bodyLimit({ maxSize: 2_000_000 }));
  app.route('/api', api);

  const root = path.relative(process.cwd(), config.webDir) || '.';
  app.use(
    '/assets/*',
    serveStatic({
      root,
      onFound: (_path, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
    }),
  );
  app.use('*', serveStatic({ root }));
  app.get('*', async (c) => {
    const html = await fs.readFile(path.join(config.webDir, 'index.html'), 'utf8').catch(() => null);
    if (!html) return c.text('The interface has not been built yet. Run: npm run build', 503);
    return c.html(html, 200, { 'Cache-Control': 'no-cache' });
  });

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: 'Something went wrong on the server. Check the terminal for details.' }, 500);
  });

  return { app, db, engine, leads };
}

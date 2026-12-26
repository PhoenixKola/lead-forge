import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { templateSchema, viewSchema } from '../../shared/schemas.ts';
import type { ServerEvent } from '../../shared/types.ts';
import { config } from '../config.ts';
import type { Scraper } from '../discovery/scraper-client.ts';
import type { LeadRepository } from '../leads/repository.ts';
import type { EventBus } from '../lib/events.ts';
import { body } from '../lib/validate.ts';
import type { Backups } from './backups.ts';
import type { Library } from './library.ts';
import type { Stats } from './stats.ts';

interface Dependencies {
  stats: Stats;
  library: Library;
  backups: Backups;
  leads: LeadRepository;
  scraper: Scraper;
  events: EventBus;
}

export function systemRoutes({ stats, library, backups, leads, scraper, events }: Dependencies) {
  return new Hono()
    .get('/health', async (c) =>
      c.json({ version: config.version, node: process.version, scraper: await scraper.health() }),
    )
    .get('/overview', (c) => c.json(stats.overview()))
    .get('/insights', (c) => c.json(stats.insights()))
    .get('/events', (c) =>
      streamSSE(c, async (stream) => {
        const send = (event: ServerEvent) =>
          void stream.writeSSE({ data: JSON.stringify(event) }).catch(() => {});
        const unsubscribe = events.subscribe(send);
        stream.onAbort(unsubscribe);
        while (!stream.aborted) {
          await stream.writeSSE({ event: 'ping', data: '' });
          await stream.sleep(20_000);
        }
      }),
    )
    .get('/views', (c) => c.json(library.views()))
    .post('/views', async (c) => c.json(library.addView(await body(c, viewSchema)), 201))
    .delete('/views/:id', (c) => {
      library.removeView(c.req.param('id'));
      return c.body(null, 204);
    })
    .get('/templates', (c) => c.json(library.templates()))
    .post('/templates', async (c) => c.json(library.addTemplate(await body(c, templateSchema)), 201))
    .put('/templates/:id', async (c) =>
      c.json(library.saveTemplate(c.req.param('id'), await body(c, templateSchema))),
    )
    .delete('/templates/:id', (c) => {
      library.removeTemplate(c.req.param('id'));
      return c.body(null, 204);
    })
    .get('/backups', async (c) => c.json(await backups.list()))
    .post('/backups', async (c) => c.json(await backups.create(), 201))
    .delete('/trash', (c) => {
      const count = leads.emptyTrash();
      events.emit({ type: 'leads', reason: 'changed', count });
      return c.json({ count });
    });
}

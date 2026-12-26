import { Hono } from 'hono';
import { z } from 'zod';
import { discoverySchema, duplicateResolutionSchema } from '../../shared/schemas.ts';
import { HttpError } from '../lib/errors.ts';
import type { EventBus } from '../lib/events.ts';
import { body, query } from '../lib/validate.ts';
import type { BatchRepository } from './batches.ts';
import type { DuplicateQueue } from './duplicates.ts';
import type { DiscoveryEngine } from './engine.ts';
import { searchPlaces } from './places.ts';

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export function discoveryRoutes(
  engine: DiscoveryEngine,
  batches: BatchRepository,
  duplicates: DuplicateQueue,
  events: EventBus,
) {
  return new Hono()
    .get('/places', async (c) => {
      const { q } = query(c, z.object({ q: z.string().trim().max(120) }));
      try {
        return c.json(await searchPlaces(q));
      } catch {
        throw new HttpError(502, 'City lookup is unavailable. You can still type the city and country.');
      }
    })
    .get('/batches', (c) => {
      const { limit, offset } = query(c, pageSchema);
      return c.json(batches.page(limit, offset));
    })
    .post('/batches', async (c) => c.json(await engine.enqueue(await body(c, discoverySchema)), 201))
    .get('/batches/:id/tiles', (c) => c.json(batches.tiles(c.req.param('id'))))
    .post('/batches/:id/stop', (c) => c.json(engine.stop(c.req.param('id'))))
    .post('/batches/:id/resume', (c) => c.json(engine.resume(c.req.param('id'))))
    .delete('/batches/:id', (c) => {
      engine.remove(c.req.param('id'));
      return c.body(null, 204);
    })
    .get('/duplicates', (c) => c.json(duplicates.pending()))
    .post('/duplicates/:id/resolve', async (c) => {
      duplicates.resolve(c.req.param('id'), (await body(c, duplicateResolutionSchema)).action);
      events.emit({ type: 'leads', reason: 'changed', count: 1 });
      return c.body(null, 204);
    });
}

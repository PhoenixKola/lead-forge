import { Hono } from 'hono';
import {
  bulkSchema,
  contactSchema,
  contactUndoSchema,
  exportSchema,
  leadCreateSchema,
  leadPatchSchema,
  leadQuerySchema,
  noteSchema,
} from '../../shared/schemas.ts';
import { toCsv } from '../lib/csv.ts';
import type { EventBus } from '../lib/events.ts';
import { body, query } from '../lib/validate.ts';
import { enrichLead } from './enrichment.ts';
import type { LeadRepository } from './repository.ts';

export function leadRoutes(leads: LeadRepository, events: EventBus) {
  const changed = (count = 1) => events.emit({ type: 'leads', reason: 'changed', count });

  return new Hono()
    .get('/', (c) => {
      const { sort, limit, offset, ...filter } = query(c, leadQuerySchema);
      return c.json(leads.list(filter, sort, limit, offset));
    })
    .post('/', async (c) => {
      const lead = leads.create(await body(c, leadCreateSchema));
      changed();
      return c.json(lead, 201);
    })
    .get('/facets', (c) => c.json(leads.facets()))
    .get('/board', (c) => {
      const { sort, limit: _l, offset: _o, ...filter } = query(c, leadQuerySchema);
      return c.json(leads.board(filter, sort));
    })
    .get('/points', (c) => {
      const { sort: _s, limit: _l, offset: _o, ...filter } = query(c, leadQuerySchema);
      return c.json(leads.points(filter));
    })
    .post('/bulk', async (c) => {
      const ids = leads.bulk(await body(c, bulkSchema));
      changed(ids.length);
      return c.json({ ids });
    })
    .post('/export', async (c) => {
      const { selection } = await body(c, exportSchema);
      const { rows, columns } = leads.exportRows(selection);
      return c.body(toCsv(rows, columns), 200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="leadforge-${new Date().toISOString().slice(0, 10)}.csv"`,
      });
    })
    .get('/:id', (c) => c.json(leads.detail(c.req.param('id'))))
    .patch('/:id', async (c) => {
      const lead = leads.update(c.req.param('id'), await body(c, leadPatchSchema));
      changed();
      return c.json(lead);
    })
    .post('/:id/contact', async (c) => {
      const lead = leads.contact(c.req.param('id'), await body(c, contactSchema));
      changed();
      return c.json(lead);
    })
    .post('/:id/contact/undo', async (c) => {
      const lead = leads.undoContact(c.req.param('id'), await body(c, contactUndoSchema));
      changed();
      return c.json(lead);
    })
    .post('/:id/enrich', async (c) => {
      const result = await enrichLead(leads, c.req.param('id'));
      changed();
      return c.json(result);
    })
    .post('/:id/notes', async (c) => {
      const note = leads.addNote(c.req.param('id'), (await body(c, noteSchema)).body);
      return c.json(note, 201);
    })
    .delete('/:id/notes/:noteId', (c) => {
      leads.deleteNote(c.req.param('id'), c.req.param('noteId'));
      return c.body(null, 204);
    });
}

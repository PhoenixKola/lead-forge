import type { Context } from 'hono';
import type { z } from 'zod';
import { HttpError } from './errors.ts';

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  throw new HttpError(422, `${where}${issue?.message ?? 'Invalid request'}`);
}

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON');
  }
  return parse(schema, value);
}

export const query = <S extends z.ZodType>(c: Context, schema: S): z.output<S> =>
  parse(schema, c.req.query());

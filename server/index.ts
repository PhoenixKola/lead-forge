import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { config } from './config.ts';

const { app, db, engine, leads } = createApp(config);
leads.purgeExpired();

const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, () => {
  engine.start();
  console.log(`\n  LeadForge ${config.version}  →  http://localhost:${config.port}\n`);
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(
    `Port ${config.port} is already in use. LeadForge may already be running, or set PORT to another value.`,
  );
  process.exit(1);
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  setTimeout(() => process.exit(1), 5000).unref();
  server.close();
  if ('closeAllConnections' in server) server.closeAllConnections();
  await engine.close();
  db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { api } from './routes/api';
import { internal } from './routes/internal';

const app = new Hono();

app.route('/api', api);
app.route('/internal', internal);

app.onError((error, c) => {
  console.error('[server] unhandled', error);
  return c.json({ type: 'error', message: 'Something went wrong in the pit lane.' }, 500);
});

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});

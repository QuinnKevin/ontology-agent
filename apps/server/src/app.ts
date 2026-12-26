import Fastify, { type FastifyInstance } from 'fastify';
import type { AppDb } from './db/client.ts';
import type { Auth } from './auth.ts';
import { registerAuthRoutes } from './auth/register-routes.ts';
import { registerMeRoute } from './routes/me.ts';
import { registerAdminUsersRoutes } from './routes/admin-users.ts';
import { registerOntologyRoutes } from './routes/ontology.ts';
import { registerDataRoutes } from './routes/data.ts';

export interface BuildAppOptions {
  db?: AppDb;
  auth?: Auth;
}

export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/health', async () => ({ ok: true }));

  if (opts.db && opts.auth) {
    registerAuthRoutes(app, opts.auth);
    registerMeRoute(app, { db: opts.db, auth: opts.auth });
    registerAdminUsersRoutes(app, { db: opts.db, auth: opts.auth });
    registerOntologyRoutes(app, { db: opts.db, auth: opts.auth });
    registerDataRoutes(app, { db: opts.db, auth: opts.auth });
  }

  return app;
}

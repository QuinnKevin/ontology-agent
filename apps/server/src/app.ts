import Fastify, { type FastifyInstance } from 'fastify';

export interface BuildAppOptions {
  db?: unknown;
  auth?: unknown;
}

export function buildApp(_opts: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/health', async () => ({ ok: true }));

  return app;
}

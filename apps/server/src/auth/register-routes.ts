import type { FastifyInstance } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import type { Auth } from '../auth.ts';

export function registerAuthRoutes(app: FastifyInstance, auth: Auth): void {
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    handler: async (request, reply) => {
      const url = new URL(request.url, `http://${request.headers.host ?? '127.0.0.1'}`);
      const respond = await auth.handler(
        new Request(url, {
          method: request.method,
          headers: fromNodeHeaders(request.headers),
          ...(request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
        }),
      );

      respond.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie' && key.toLowerCase() !== 'content-type') reply.header(key, value);
      });
      const setCookies = typeof respond.headers.getSetCookie === 'function' ? respond.headers.getSetCookie() : [];
      if (setCookies.length > 0) reply.header('set-cookie', setCookies);

      const text = await respond.text();
      if (!text) return reply.code(respond.status).send();
      const contentType = respond.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        try { return reply.code(respond.status).send(JSON.parse(text)); }
        catch { /* fall through */ }
      }
      return reply.code(respond.status).type(contentType || 'text/plain').send(text);
    },
  });
}

import type { FastifyInstance } from 'fastify';
import type { AppDb } from '../db/client.ts';
import type { Auth } from '../auth.ts';
import { requireUser } from '../auth/require-user.ts';
import { getUserRole } from '../auth/roles.ts';

export function registerMeRoute(app: FastifyInstance, deps: { db: AppDb; auth: Auth }): void {
  app.get('/api/me', { preHandler: requireUser(deps.auth) }, async (request) => {
    const user = request.user!;
    const role = getUserRole(deps.db, user.id);
    return { id: user.id, email: user.email, name: user.name, role };
  });
}

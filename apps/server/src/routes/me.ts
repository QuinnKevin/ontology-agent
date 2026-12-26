import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../db/client.ts';
import type { Auth } from '../auth.ts';
import { requireUser } from '../auth/require-user.ts';
import { appRoles, appUserRoles } from '../db/schema.ts';

export function registerMeRoute(app: FastifyInstance, deps: { db: AppDb; auth: Auth }): void {
  app.get('/api/me', { preHandler: requireUser(deps.auth) }, async (request) => {
    const user = request.user!;
    const role = deps.db.db
      .select({ name: appRoles.name, label: appRoles.label })
      .from(appUserRoles)
      .innerJoin(appRoles, eq(appUserRoles.roleId, appRoles.id))
      .where(eq(appUserRoles.userId, user.id))
      .get();
    return { id: user.id, email: user.email, name: user.name, role: role ?? null };
  });
}

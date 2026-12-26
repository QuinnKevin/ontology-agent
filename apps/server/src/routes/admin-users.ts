import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDb } from '../db/client.ts';
import type { Auth } from '../auth.ts';
import { requireUser } from '../auth/require-user.ts';
import { requireAdmin } from '../auth/require-admin.ts';
import { ROLE_DEFS, type RoleName } from '../auth/roles.ts';
import { appRoles, appUserRoles, user as userTable } from '../db/schema.ts';

const RoleBody = z.object({ roleName: z.enum(ROLE_DEFS.map((r) => r.name) as [RoleName, ...RoleName[]]) });

export function registerAdminUsersRoutes(app: FastifyInstance, deps: { db: AppDb; auth: Auth }): void {
  const preHandler = [requireUser(deps.auth), requireAdmin(deps.db)];

  app.get('/api/admin/users', { preHandler }, async () => {
    const rows = deps.db.db
      .select({
        id: userTable.id,
        email: userTable.email,
        name: userTable.name,
        createdAt: userTable.createdAt,
        roleName: appRoles.name,
        roleLabel: appRoles.label,
      })
      .from(userTable)
      .leftJoin(appUserRoles, eq(appUserRoles.userId, userTable.id))
      .leftJoin(appRoles, eq(appRoles.id, appUserRoles.roleId))
      .all();

    return {
      users: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        createdAt: r.createdAt,
        role: r.roleName ? { name: r.roleName, label: r.roleLabel } : null,
      })),
    };
  });

  app.put('/api/admin/users/:id/role', { preHandler }, async (request, reply) => {
    const parsed = RoleBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid role' });
    const targetId = (request.params as { id: string }).id;
    const target = deps.db.db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.id, targetId))
      .get();
    if (!target) return reply.code(404).send({ error: 'user not found' });
    if (target.id === request.user!.id) return reply.code(403).send({ error: 'cannot change own role' });

    const role = deps.db.db
      .select({ id: appRoles.id, name: appRoles.name, label: appRoles.label })
      .from(appRoles)
      .where(eq(appRoles.name, parsed.data.roleName))
      .get();
    if (!role) return reply.code(400).send({ error: 'invalid role' });

    deps.db.db
      .insert(appUserRoles)
      .values({ userId: target.id, roleId: role.id })
      .onConflictDoUpdate({ target: appUserRoles.userId, set: { roleId: role.id } })
      .run();

    return { ok: true, userId: target.id, role: { name: role.name, label: role.label } };
  });
}

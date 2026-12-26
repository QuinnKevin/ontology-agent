import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppDb } from '../db/client.ts';
import { getUserRole } from './roles.ts';

export function requireAdmin(appDb: AppDb) {
  return async function requireAdminHandler(request: FastifyRequest, reply: FastifyReply) {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    const role = getUserRole(appDb, user.id);
    if (role?.name !== 'admin') return reply.code(403).send({ error: 'forbidden' });
  };
}

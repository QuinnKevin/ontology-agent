import type { FastifyInstance } from 'fastify';
import type { AppDb } from '../db/client.ts';
import type { Auth } from '../auth.ts';
import { requireUser } from '../auth/require-user.ts';
import { abilityForUser, actionSubject, visibleFields } from '../permissions/ability.ts';
import { getCurrentOntology } from '../ontology/repository.ts';

export function registerOntologyRoutes(app: FastifyInstance, deps: { db: AppDb; auth: Auth }): void {
  app.get('/api/ontology', { preHandler: requireUser(deps.auth) }, async (request) => {
    const ability = abilityForUser(deps.db, request.user!.id);
    const current = getCurrentOntology(deps.db);
    if (!current) return { version: null, objects: [], links: [], actions: [] };
    const def = current.definition;

    const objects = def.objects
      .filter((o) => ability.can('read', o.name))
      .map((o) => {
        const allowed = new Set(visibleFields(ability, def, o.name));
        return {
          name: o.name,
          displayName: o.displayName ?? o.name,
          properties: o.properties.filter((p) => allowed.has(p.name)),
        };
      });
    const names = new Set(objects.map((o) => o.name));
    const links = (def.links ?? []).filter((l) => names.has(l.from) && names.has(l.to));
    const actions = (def.actions ?? []).filter((a) => ability.can('approve', actionSubject(a.name)));

    return { version: current.version, objects, links, actions };
  });
}

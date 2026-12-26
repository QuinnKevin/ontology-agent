import type { FastifyInstance } from 'fastify';
import type { AppDb } from '../db/client.ts';
import type { Auth } from '../auth.ts';
import { requireUser } from '../auth/require-user.ts';
import { abilityForUser, rowCondition, visibleFields } from '../permissions/ability.ts';
import { composeWhere, FilterError } from '../permissions/row-filter.ts';
import { getCurrentOntology } from '../ontology/repository.ts';

const parseNonNegativeInt = (raw: unknown): number | null => {
  if (raw === undefined) return null;
  if (typeof raw !== 'string' || raw.trim() === '') return Number.NaN;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : Number.NaN;
};

export function registerDataRoutes(app: FastifyInstance, deps: { db: AppDb; auth: Auth }): void {
  app.get('/api/data/:objectType', { preHandler: requireUser(deps.auth) }, async (request, reply) => {
    const objectType = (request.params as { objectType: string }).objectType;
    const q = request.query as Record<string, unknown>;

    const current = getCurrentOntology(deps.db);
    if (!current) return reply.code(404).send({ error: 'no ontology' });

    // Check the grant before looking the object up: unknown and ungranted objects answer the same 403,
    // so callers cannot enumerate ontology object names.
    const ability = abilityForUser(deps.db, request.user!.id);
    if (!ability.can('read', objectType)) return reply.code(403).send({ error: 'forbidden' });

    const obj = current.definition.objects.find((o) => o.name === objectType);
    if (!obj) return reply.code(404).send({ error: 'unknown object' });

    const allowed = new Set(visibleFields(ability, current.definition, objectType));

    const rawLimit = parseNonNegativeInt(q.limit);
    const rawOffset = parseNonNegativeInt(q.offset);
    if (Number.isNaN(rawLimit) || Number.isNaN(rawOffset)) {
      return reply.code(400).send({ error: 'limit and offset must be non-negative integers' });
    }
    if (rawLimit === 0) return reply.code(400).send({ error: 'limit must be at least 1' });
    const limit = Math.min(rawLimit ?? 50, 200);
    const offset = rawOffset ?? 0;

    let userFilter: Record<string, unknown> | null = null;
    if (q.filter !== undefined) {
      if (typeof q.filter !== 'string') return reply.code(400).send({ error: 'invalid filter' });
      try {
        const parsed: unknown = JSON.parse(q.filter);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return reply.code(400).send({ error: 'invalid filter' });
        userFilter = parsed as Record<string, unknown>;
      } catch {
        return reply.code(400).send({ error: 'invalid filter JSON' });
      }
    }

    // A filter may only reference fields this caller can already read. Otherwise equality/$in on a
    // hidden field combined with `total` would act as a yes/no oracle for the hidden value.
    if (userFilter) {
      for (const key of Object.keys(userFilter)) {
        if (!allowed.has(key)) return reply.code(400).send({ error: 'filter field is not visible' });
      }
    }

    let where: { whereSql: string; params: unknown[] } | null;
    try {
      where = composeWhere(rowCondition(ability, objectType), userFilter);
    } catch (e) {
      if (e instanceof FilterError) return reply.code(400).send({ error: e.message });
      throw e;
    }

    const clause = where ? ' AND (' + where.whereSql + ')' : '';
    const params: unknown[] = where ? [objectType, ...where.params] : [objectType];
    const baseSql = 'FROM app_instances WHERE object_type = ?' + clause;

    const totalRow = deps.db.sqlite.prepare('SELECT COUNT(*) AS n ' + baseSql).get(...params) as { n: number };
    const dataRows = deps.db.sqlite
      .prepare('SELECT id, props, version ' + baseSql + ' ORDER BY id LIMIT ? OFFSET ?')
      .all(...params, limit, offset) as { id: string; props: string; version: number }[];

    const rows = dataRows.map((r) => {
      const full = JSON.parse(r.props) as Record<string, unknown>;
      const props: Record<string, unknown> = {};
      for (const key of Object.keys(full)) if (allowed.has(key)) props[key] = full[key];
      return { id: r.id, props, version: r.version };
    });

    return { objectType, total: totalRow.n, rows };
  });
}

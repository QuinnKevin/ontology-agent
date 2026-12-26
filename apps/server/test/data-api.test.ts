import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { openDb, type AppDb } from '../src/db/client.ts';
import { migrate } from '../src/db/migrate.ts';
import { ensureRoles } from '../src/auth/roles.ts';
import { createAuth } from '../src/auth.ts';
import { buildApp } from '../src/app.ts';
import { saveOntologyVersion, type OntologyDef } from '../src/ontology/repository.ts';
import { user as userTable } from '../src/db/schema.ts';

const ontology = JSON.parse(readFileSync(new URL('./fixtures/mini-ontology.json', import.meta.url), 'utf8')) as OntologyDef;

const cookieOf = (headers: Record<string, unknown>): string => {
  const raw = headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : String(raw ?? '');
  return value.split(';')[0] ?? '';
};

describe('ontology + data APIs with row/field permissions', () => {
  let appDb: AppDb;
  let app: ReturnType<typeof buildApp>;
  let salesCookie = '';
  let managerCookie = '';
  let nobodyCookie = '';

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
    appDb = openDb(':memory:');
    migrate(appDb);
    ensureRoles(appDb);
    saveOntologyVersion(appDb, ontology, { version: 1 });
    app = buildApp({ db: appDb, auth: createAuth(appDb) });
    await app.ready();

    const put = (objectType: string, id: string, props: Record<string, unknown>) => {
      appDb.sqlite.prepare('INSERT INTO app_instances (object_type, id, props, version, updated_at) VALUES (?, ?, ?, 1, ?)').run(objectType, id, JSON.stringify(props), Date.now());
    };
    put('order', 'ORD-001', { order_no: 'SO-001', customer_id: 'C-1', owner: '李四', total_amount_usd: '100.00', cost_usd: '60.00' });
    put('order', 'ORD-002', { order_no: 'SO-002', customer_id: 'C-1', owner: '王强', total_amount_usd: '200.00', cost_usd: '120.00' });
    put('order', 'ORD-003', { order_no: 'SO-003', customer_id: 'C-2', owner: '王强', total_amount_usd: '300.00', cost_usd: '180.00' });
    put('order', 'ORD-004', { order_no: 'SO-004', customer_id: 'C-2', owner: '李四', total_amount_usd: '400.00', cost_usd: '240.00' });
    put('customer', 'C-1', { customer_name: 'ACME', owner: '王强', credit_limit_usd: '5000.00' });
    put('customer', 'C-2', { customer_name: 'Globex', owner: '李四', credit_limit_usd: '7000.00' });
    put('assignment', 'A-1', { assignment_id: 'A-1', order_id: 'ORD-002' });

    const signUp = async (email: string, name: string) => {
      const res = await app.inject({
        method: 'POST', url: '/api/auth/sign-up/email',
        payload: { email, name, password: 'password123' },
      });
      expect(res.statusCode).toBe(200);
      return { cookie: cookieOf(res.headers as Record<string, unknown>), id: res.json().user.id as string };
    };

    const sv = await signUp('sales@example.com', '业务员甲');
    const mv = await signUp('manager@example.com', '主管甲');
    const nv = await signUp('nobody@example.com', '无角色');
    salesCookie = sv.cookie;
    managerCookie = mv.cookie;
    nobodyCookie = nv.cookie;
    appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-sales')").run(sv.id);
    appDb.sqlite.prepare("INSERT INTO app_user_roles (user_id, role_id) VALUES (?, 'role-manager')").run(mv.id);

    appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name, row_filter, visible_props) VALUES ('role-sales', 'order', ?, ?)").run(JSON.stringify({ owner: '王强' }), JSON.stringify(['order_no', 'owner', 'total_amount_usd']));
    for (const name of ['order', 'customer', 'assignment']) {
      appDb.sqlite.prepare("INSERT INTO app_object_grants (role_id, object_name, row_filter, visible_props) VALUES ('role-manager', ?, NULL, NULL)").run(name);
    }
  });

  afterAll(async () => {
    await app.close();
    appDb.sqlite.close();
  });

  it('GET /api/ontology lists only granted objects and visible fields', async () => {
    const sales = await app.inject({ method: 'GET', url: '/api/ontology', headers: { cookie: salesCookie } });
    expect(sales.statusCode).toBe(200);
    const body = sales.json();
    expect(body.objects.map((o: { name: string }) => o.name)).toEqual(['order']);
    const order = body.objects[0];
    expect(order.properties.map((p: { name: string }) => p.name)).toEqual(['order_no', 'owner', 'total_amount_usd']);
    expect(JSON.stringify(order)).not.toContain('cost_usd');

    const manager = await app.inject({ method: 'GET', url: '/api/ontology', headers: { cookie: managerCookie } });
    expect(manager.json().objects.map((o: { name: string }) => o.name).sort()).toEqual(['assignment', 'customer', 'order']);
    expect(manager.json().objects.find((o: { name: string }) => o.name === 'order').properties.map((p: { name: string }) => p.name)).toContain('cost_usd');
  });

  it('GET /api/data/order shows only rows the role may see, hides cost, and reports filtered total', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(2);
    expect(res.json().rows.map((r: { id: string }) => r.id).sort()).toEqual(['ORD-002', 'ORD-003']);
    expect(JSON.stringify(res.json().rows)).not.toContain('cost_usd');
    expect(res.json().rows[0].props.owner).toBe('王强');
  });

  it('user filter cannot relax the row condition (owner=李四 yields zero rows; $in is intersected)', async () => {
    const eq1 = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify({ owner: '李四' }) } });
    expect(eq1.statusCode).toBe(200);
    expect(eq1.json().total).toBe(0);
    expect(eq1.json().rows).toEqual([]);

    const in1 = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify({ owner: { $in: ['李四', '王强'] } }) } });
    expect(in1.statusCode).toBe(200);
    expect(in1.json().total).toBe(2);
    expect(in1.json().rows.every((r: { props: { owner: string } }) => r.props.owner === '王强')).toBe(true);
  });

  it('rejects filters on hidden or unknown fields (no side-channel through total)', async () => {
    for (const filter of [{ cost_usd: '120.00' }, { cost_usd: { $in: ['120.00', '999.00'] } }, { nope: 'x' }]) {
      const res = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify(filter) } });
      expect(res.statusCode).toBe(400);
    }
    const ok = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify({ owner: '王强' }) } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().total).toBe(2);
  });

  it('accepts a boolean filter value without a 500', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify({ owner: true }) } });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(0);
  });

  it('applies the row filter in SQL before limit/offset', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { limit: '1' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(2);
    expect(res.json().rows).toHaveLength(1);
    expect(res.json().rows[0].id).toBe('ORD-002');
  });

  it('caps limit at 200 and rejects invalid limit/filter', async () => {
    const bad = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: '{broken' } });
    expect(bad.statusCode).toBe(400);
    const badOp = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { filter: JSON.stringify({ owner: { $ne: 'x' } }) } });
    expect(badOp.statusCode).toBe(400);
    const badLimit = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: salesCookie }, query: { limit: '0' } });
    expect(badLimit.statusCode).toBe(400);
    const big = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: managerCookie }, query: { limit: '999' } });
    expect(big.statusCode).toBe(200);
    expect(big.json().rows.length).toBeLessThanOrEqual(200);
  });

  it('returns 403 for both ungranted and unknown objects (no existence oracle), 401 without login', async () => {
    const forbidden = await app.inject({ method: 'GET', url: '/api/data/customer', headers: { cookie: salesCookie } });
    expect(forbidden.statusCode).toBe(403);
    const unknownSales = await app.inject({ method: 'GET', url: '/api/data/nope', headers: { cookie: salesCookie } });
    expect(unknownSales.statusCode).toBe(403);
    const unknownManager = await app.inject({ method: 'GET', url: '/api/data/nope', headers: { cookie: managerCookie } });
    expect(unknownManager.statusCode).toBe(403);
    const unauth = await app.inject({ method: 'GET', url: '/api/data/order' });
    expect(unauth.statusCode).toBe(401);
    const noRole = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: nobodyCookie } });
    expect(noRole.statusCode).toBe(403);
  });

  it('manager sees all rows and all fields', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/data/order', headers: { cookie: managerCookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(4);
    expect(res.json().rows.some((r: { props: Record<string, unknown> }) => r.props.cost_usd !== undefined)).toBe(true);
  });
});

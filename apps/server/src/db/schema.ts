import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// ---------------------------------------------------------------------------
// better-auth core tables (required shape; column property names must match the
// field names better-auth asks for — the Drizzle adapter maps them by property).
// ---------------------------------------------------------------------------

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
}, (t) => [index('session_user_id_idx').on(t.userId)]);

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
}, (t) => [index('account_user_id_idx').on(t.userId)]);

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
}, (t) => [index('verification_identifier_idx').on(t.identifier)]);

// ---------------------------------------------------------------------------
// App tables (M1). No better-auth plugin is in use — roles are ours.
// ---------------------------------------------------------------------------

export const appRoles = sqliteTable('app_roles', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  label: text('label').notNull(),
});

export const appUserRoles = sqliteTable('app_user_roles', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  roleId: text('role_id').notNull().references(() => appRoles.id, { onDelete: 'restrict' }),
});

export const appObjectGrants = sqliteTable('app_object_grants', {
  roleId: text('role_id').notNull().references(() => appRoles.id, { onDelete: 'cascade' }),
  objectName: text('object_name').notNull(),
  rowFilter: text('row_filter'),
  visibleProps: text('visible_props'),
}, (t) => [primaryKey({ columns: [t.roleId, t.objectName] })]);

export const appActionGrants = sqliteTable('app_action_grants', {
  roleId: text('role_id').notNull().references(() => appRoles.id, { onDelete: 'cascade' }),
  actionName: text('action_name').notNull(),
}, (t) => [primaryKey({ columns: [t.roleId, t.actionName] })]);

export const appOntologyVersions = sqliteTable('app_ontology_versions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  version: integer('version').notNull().unique(),
  definition: text('definition').notNull(),
  createdAt: integer('created_at').notNull(),
  createdBy: text('created_by'),
});

export const appInstances = sqliteTable('app_instances', {
  objectType: text('object_type').notNull(),
  id: text('id').notNull(),
  props: text('props').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: integer('updated_at').notNull(),
  updatedBy: text('updated_by'),
}, (t) => [primaryKey({ columns: [t.objectType, t.id] })]);

export const authSchema = { user, session, account, verification };
export const appSchema = { appRoles, appUserRoles, appObjectGrants, appActionGrants, appOntologyVersions, appInstances };
export const schema = { ...authSchema, ...appSchema };

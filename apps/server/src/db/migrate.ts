import type { AppDb } from './client.ts';

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "email_verified" integer NOT NULL DEFAULT 0,
  "image" text,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "token" text NOT NULL UNIQUE,
  "expires_at" integer NOT NULL,
  "ip_address" text,
  "user_agent" text,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "session_user_id_idx" ON "session" ("user_id");

CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY NOT NULL,
  "account_id" text NOT NULL,
  "provider_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "access_token" text,
  "refresh_token" text,
  "id_token" text,
  "access_token_expires_at" integer,
  "refresh_token_expires_at" integer,
  "scope" text,
  "password" text,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "account_user_id_idx" ON "account" ("user_id");

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY NOT NULL,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expires_at" integer NOT NULL,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");

CREATE TABLE IF NOT EXISTS "app_roles" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL UNIQUE,
  "label" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "app_user_roles" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "role_id" text NOT NULL REFERENCES "app_roles"("id") ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS "app_object_grants" (
  "role_id" text NOT NULL REFERENCES "app_roles"("id") ON DELETE CASCADE,
  "object_name" text NOT NULL,
  "row_filter" text,
  "visible_props" text,
  PRIMARY KEY ("role_id", "object_name")
);

CREATE TABLE IF NOT EXISTS "app_action_grants" (
  "role_id" text NOT NULL REFERENCES "app_roles"("id") ON DELETE CASCADE,
  "action_name" text NOT NULL,
  PRIMARY KEY ("role_id", "action_name")
);

CREATE TABLE IF NOT EXISTS "app_ontology_versions" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "version" integer NOT NULL UNIQUE,
  "definition" text NOT NULL,
  "created_at" integer NOT NULL,
  "created_by" text
);

CREATE TABLE IF NOT EXISTS "app_instances" (
  "object_type" text NOT NULL,
  "id" text NOT NULL,
  "props" text NOT NULL,
  "version" integer NOT NULL DEFAULT 1,
  "updated_at" integer NOT NULL,
  "updated_by" text,
  PRIMARY KEY ("object_type", "id")
);
`;

export function migrate(appDb: AppDb): void {
  appDb.sqlite.exec(MIGRATION_SQL);
}

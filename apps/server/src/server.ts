import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db/client.ts';
import { migrate } from './db/migrate.ts';
import { createAuth } from './auth.ts';

export async function startServer(): Promise<string> {
  try { process.loadEnvFile('.env'); } catch { /* no .env file is fine */ }
  const config = loadConfig();
  if (config.databasePath !== ':memory:') mkdirSync(dirname(config.databasePath), { recursive: true });
  const appDb = openDb(config.databasePath);
  migrate(appDb);
  const defaultWebDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
  const webDist = process.env.WEB_DIST ?? defaultWebDist;
  if (existsSync(webDist)) console.log(`serving built web UI from ${webDist}`);
  const app = buildApp({ db: appDb, auth: createAuth(appDb), webDist });
  const address = await app.listen({ port: config.port, host: config.host });
  console.log(`ontology-agent server listening on ${address}`);
  const shutdown = async (): Promise<void> => {
    await app.close();
    appDb.sqlite.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
  return address;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}

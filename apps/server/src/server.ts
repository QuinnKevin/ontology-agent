import { pathToFileURL } from 'node:url';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

export async function startServer(): Promise<string> {
  const config = loadConfig();
  const app = buildApp();
  const address = await app.listen({ port: config.port, host: config.host });
  console.log(`ontology-agent server listening on ${address}`);
  return address;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}

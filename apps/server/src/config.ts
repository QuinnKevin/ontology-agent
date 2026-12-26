export interface ServerConfig {
  port: number;
  host: string;
  databasePath: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const host = env.HOST?.trim() || '127.0.0.1';
  const databasePath = env.DATABASE_PATH?.trim() || 'data/dev.sqlite';
  return { port, host, databasePath };
}

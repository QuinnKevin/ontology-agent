import z from '@deepseek-ai/schemastery'
import { OntologyService } from './src/service.js'

export const name = 'agent-platform-host'
export const Config = z.object({
  dataDir: z.string().default('agent-platform-data'),
  roles: z.any().default([]),
})
export function apply(ctx, config) {
  const service = new OntologyService({ dataDir: config.dataDir, roles: config.roles ?? [] });
  const dispose = ctx.provide('ontology', service);
  return () => { dispose(); };
}

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';

describe('built web UI hosting', () => {
  it('serves the built index.html from webDist when configured', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'oa-web-'));
    writeFileSync(join(dir, 'index.html'), '<html><body>SPA_OK</body></html>');
    const app = buildApp({ webDist: dir });
    await app.ready();
    const res = await app.inject('/');
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('SPA_OK');
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

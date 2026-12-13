import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
export async function createAuditLog(storage) {
    const file = join(storage.dir, 'audit.jsonl');
    const append = async (layer, rec) => {
        await appendFile(file, JSON.stringify({ ...rec, layer }) + '\n');
    };
    return {
        appendProposal: rec => append('proposal', rec),
        appendDecision: rec => append('decision', rec),
        appendExecution: rec => append('execution', rec),
        async query(filter) {
            let content;
            try {
                content = await readFile(file, 'utf8');
            }
            catch {
                return [];
            }
            const rows = [];
            const affectedHit = (r) => {
                const list = r.detail?.affected ?? [];
                return list.some(a => (!filter.objectType || a.objectType === filter.objectType) && (!filter.objectId || a.id === filter.objectId));
            };
            const changesHit = (r) => {
                const list = r.detail?.changes ?? [];
                return list.some(c => (!filter.objectType || c.objectType === filter.objectType) && (!filter.objectId || c.id === filter.objectId));
            };
            for (const line of content.split('\n')) {
                if (!line.trim())
                    continue;
                try {
                    const r = JSON.parse(line);
                    if (filter.objectType) {
                        const own = r.objectType === filter.objectType && (!filter.objectId || r.objectId === filter.objectId);
                        if (!own && !affectedHit(r) && !changesHit(r))
                            continue;
                    }
                    if (filter.actor !== undefined && r.actor !== filter.actor)
                        continue;
                    if (filter.from && r.at < filter.from)
                        continue;
                    if (filter.to && r.at > filter.to)
                        continue;
                    rows.push(r);
                }
                catch { /* skip bad line */ }
            }
            return rows;
        },
    };
}

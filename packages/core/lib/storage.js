import { mkdir, appendFile, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
export class DuplicateIdError extends Error {
    constructor(id) { super(`duplicate id: ${id}`); this.name = 'DuplicateIdError'; }
}
export class InstanceNotFoundError extends Error {
    constructor(type, id) { super(`instance not found: ${type}:${id}`); this.name = 'InstanceNotFoundError'; }
}
export async function openStorage(dir) {
    const instDir = join(dir, 'instances');
    await mkdir(instDir, { recursive: true });
    const ids = new Map();
    let ontologyLoaded = false;
    let ontology = null;
    const fileOf = (type) => join(instDir, encodeURIComponent(type) + '.jsonl');
    const scan = async function* (type) {
        let content;
        try {
            content = await readFile(fileOf(type), 'utf8');
        }
        catch {
            return;
        }
        for (const line of content.split('\n')) {
            if (!line.trim())
                continue;
            try {
                const o = JSON.parse(line);
                yield { id: String(o.id), props: (o.props ?? {}) };
            }
            catch { /* skip bad line */ }
        }
    };
    return {
        dir,
        async loadOntology() {
            if (!ontologyLoaded) {
                try {
                    ontology = JSON.parse(await readFile(join(dir, 'ontology.json'), 'utf8'));
                }
                catch {
                    ontology = null;
                }
                ontologyLoaded = true;
            }
            return ontology;
        },
        async saveOntology(def) { await writeFile(join(dir, 'ontology.json'), JSON.stringify(def, null, 2)); ontology = def; ontologyLoaded = true; },
        async appendInstance(type, id, props) {
            let set = ids.get(type);
            if (!set) {
                set = new Set();
                for await (const r of scan(type))
                    set.add(r.id);
                ids.set(type, set);
            }
            if (set.has(id))
                throw new DuplicateIdError(id);
            set.add(id);
            await appendFile(fileOf(type), JSON.stringify({ id, props }) + '\n');
        },
        async updateInstance(type, id, props) {
            let content;
            try {
                content = await readFile(fileOf(type), 'utf8');
            }
            catch {
                throw new InstanceNotFoundError(type, id);
            }
            const lines = content.split('\n');
            let found = false;
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                if (!line.trim())
                    continue;
                try {
                    const o = JSON.parse(line);
                    if (String(o.id) === id) {
                        o.props = { ...(o.props ?? {}), ...props };
                        lines[i] = JSON.stringify(o);
                        found = true;
                        break;
                    }
                }
                catch { /* keep unparseable line verbatim */ }
            }
            if (!found)
                throw new InstanceNotFoundError(type, id);
            await writeFile(fileOf(type), lines.join('\n'));
        },
        scan,
        async reset() { await rm(instDir, { recursive: true, force: true }); await mkdir(instDir, { recursive: true }); ids.clear(); },
    };
}

export function createQueryEngine(storage) {
    const scanAll = async (type) => {
        const rows = [];
        for await (const r of storage.scan(type))
            rows.push(r);
        return rows;
    };
    const matches = (inst, filter) => Object.entries(filter).every(([k, v]) => {
        const actual = inst.props[k];
        if (typeof v === 'object' && v !== null && 'in' in v)
            return v.in.includes(actual);
        return actual === v;
    });
    return {
        async get(type, id) { const rows = await scanAll(type); return rows.find(r => r.id === id) ?? null; },
        async find(type, filter) { const rows = await scanAll(type); return rows.filter(i => matches(i, filter)); },
    };
}

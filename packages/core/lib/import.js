import { DuplicateIdError as DupErr } from './storage.js';
const parseCsv = (text) => {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                    continue;
                }
                inQuotes = false;
                continue;
            }
            field += ch;
            continue;
        }
        if (ch === '"') {
            inQuotes = true;
            continue;
        }
        if (ch === ',') {
            row.push(field);
            field = '';
            continue;
        }
        if (ch === '\n') {
            row.push(field);
            field = '';
            rows.push(row);
            row = [];
            continue;
        }
        if (ch === '\r')
            continue;
        field += ch;
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
};
export async function importCsv(csvText, mapping, storage, targetType, def, idColumn = 'id') {
    const result = { imported: 0, skipped: [], errors: [] };
    const rows = parseCsv(csvText.replace(/^\uFEFF/, ''));
    if (rows.length === 0)
        return result;
    const header = rows[0];
    if (!header.includes(idColumn)) {
        result.errors.push({ line: 1, reason: `missing ${idColumn} column` });
        return result;
    }
    const obj = def?.objects.find(o => o.name === targetType);
    const propTypes = new Map((obj?.properties ?? []).map(p => [p.name, p.type]));
    for (let i = 1; i < rows.length; i++) {
        const line = i + 1;
        const row = rows[i];
        if (row.length !== header.length) {
            result.errors.push({ line, reason: `column count ${row.length} != ${header.length}` });
            continue;
        }
        const cells = {};
        header.forEach((h, idx) => { cells[h] = row[idx] ?? ''; });
        const id = cells[idColumn] ?? '';
        if (!id) {
            result.errors.push({ line, reason: 'missing id' });
            continue;
        }
        const props = {};
        let typeError = '';
        for (const [col, prop] of Object.entries(mapping)) {
            const v = cells[col];
            const t = propTypes.get(prop);
            const propDef = obj?.properties.find(x => x.name === prop);
            if (propDef?.required && (v === '' || v === undefined)) {
                typeError = `prop ${prop} is required`;
                break;
            }
            let normalized = v;
            if (t === 'money') {
                if (!/^-?\d+(\.\d{1,2})?$/.test(v)) {
                    typeError = `prop ${prop} expects money format (e.g. 100.00)`;
                    break;
                }
                const [i, f = ''] = v.replace('-', '').split('.');
                normalized = (v.startsWith('-') ? '-' : '') + i + '.' + (f + '00').slice(0, 2);
            }
            else if (t === 'number' && !/^-?\d+(\.\d+)?$/.test(v)) {
                typeError = `prop ${prop} expects number`;
                break;
            }
            props[prop] = normalized;
        }
        if (typeError) {
            result.errors.push({ line, reason: typeError });
            continue;
        }
        try {
            await storage.appendInstance(targetType, id, props);
            result.imported++;
        }
        catch (e) {
            if (e instanceof DupErr)
                result.skipped.push({ line, reason: `duplicate id ${id}` });
            else
                result.errors.push({ line, reason: String(e) });
        }
    }
    return result;
}

/** 单据编号生成:给定前缀与既有编号集合,取最大数字后缀+1。纯函数。 */
export function nextDocId(prefix, existingIds) {
    const re = new RegExp("^" + prefix + "-(\\d+)$");
    let max = 0;
    for (const id of existingIds) {
        const m = re.exec(id);
        if (m) {
            const n = parseInt(m[1], 10);
            if (n > max)
                max = n;
        }
    }
    return prefix + "-" + (max + 1);
}

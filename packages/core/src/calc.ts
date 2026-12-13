/** 金额十进制字符串运算(禁止浮点):最小单位分为基准。 */
const toCents = (v: string | number): number => {
  const s = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  const neg = s.startsWith('-');
  const [i, f = ''] = s.replace('-', '').split('.');
  const frac = (f + '00').slice(0, 2);
  const cents = parseInt(i, 10) * 100 + parseInt(frac, 10);
  return neg ? -cents : cents;
};
const centsToMoney = (c: number): string => {
  const neg = c < 0;
  const a = Math.abs(Math.round(c));
  const i = Math.floor(a / 100);
  const f = String(a % 100).padStart(2, '0');
  return (neg ? '-' : '') + i + '.' + f;
};
export const moneyMultiply = (a: string | number, b: string | number): string => centsToMoney(toCents(a) * toCents(b) / 100);
export const moneyAdd = (a: string | number, b: string | number): string => centsToMoney(toCents(a) + toCents(b));

/** 先填默认值,再按公式计算并覆盖参数;返回新参数对象(引擎算,不采信候选参数)。 */
export function applyCalcAndDefaults(def: { functions?: unknown[] }, params: Record<string, unknown>): Record<string, unknown> {
  const p = { ...params };
  for (const raw of def.functions ?? []) {
    const f = typeof raw === 'string' ? { fn: raw } : (raw as Record<string, any>);
    if (f.fn === 'fill-default') {
      const k = String(f.param);
      if (p[k] === undefined || p[k] === null || p[k] === '') p[k] = f.value;
    }
  }
  for (const raw of def.functions ?? []) {
    const f = typeof raw === 'string' ? { fn: raw } : (raw as Record<string, any>);
    if (f.fn === 'calculate') {
      const a = f.a?.param !== undefined ? p[String(f.a.param)] : f.a?.value;
      const b = f.b?.param !== undefined ? p[String(f.b.param)] : f.b?.value;
      p[String(f.field)] = f.op === 'multiply' ? moneyMultiply(a, b) : moneyAdd(a, b);
    }
  }
  return p;
}
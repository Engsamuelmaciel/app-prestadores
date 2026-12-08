// R2 imitado em memória (só testes e servidor local).
export function criarR2() {
  const m = new Map();
  return {
    async put(k, v, op) { m.set(k, { bytes: Buffer.from(v), meta: op?.httpMetadata }); },
    async get(k) { const o = m.get(k); return o ? { body: new Blob([o.bytes]).stream(), httpMetadata: o.meta, size: o.bytes.length } : null; },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    _tem: k => m.has(k), _n: () => m.size,
  };
}

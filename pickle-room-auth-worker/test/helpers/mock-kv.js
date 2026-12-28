// In-memory Cloudflare KV mock with TTL, an injectable clock, and optional async delay
// (to force interleaving in concurrency tests).

export class MockKV {
  constructor({ now = () => Date.now(), delayMs = 0 } = {}) {
    this.map = new Map();
    this.now = now;
    this.delayMs = delayMs;
    this.puts = [];
    this.gets = [];
    this.deletes = [];
    this.failGets = false;
    this.failPuts = false;
  }

  async _wait() {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
  }

  _entry(key) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.expireAt !== null && this.now() >= e.expireAt) {
      this.map.delete(key);
      return undefined;
    }
    return e;
  }

  async get(key, type) {
    if (this.failGets) throw new Error('mock kv get failure');
    await this._wait();
    this.gets.push(key);
    const e = this._entry(key);
    if (!e) return null;
    if (type === 'json') return JSON.parse(e.value);
    return e.value;
  }

  async put(key, value, opts = {}) {
    if (this.failPuts) throw new Error('mock kv put failure');
    await this._wait();
    const expireAt = typeof opts.expirationTtl === 'number' ? this.now() + opts.expirationTtl * 1000 : null;
    const str = String(value);
    this.map.set(key, { value: str, expireAt });
    this.puts.push({ key, value: str, opts: { ...opts }, expireAt });
  }

  async delete(key) {
    await this._wait();
    const existed = this.map.delete(key);
    this.deletes.push({ key, existed });
    return undefined;
  }

  keys() {
    return Array.from(this.map.keys()).filter((k) => this._entry(k) !== undefined);
  }

  dump() {
    const o = {};
    for (const k of this.keys()) o[k] = this.map.get(k).value;
    return o;
  }

  putsForKey(key) {
    return this.puts.filter((p) => p.key === key);
  }
}

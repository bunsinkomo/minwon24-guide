// In-memory Durable Object mock for AuthCoordinator.
// The storage methods are async with an optional delay so concurrent requests interleave at
// `await` points — proving the DO's serialization still keeps operations atomic.

import { AuthCoordinator } from '../../src/coordinator.js';

export class MockDoStorage {
  constructor({ delayMs = 0 } = {}) {
    this.map = new Map();
    this.puts = [];
    this.gets = [];
    this.deletes = [];
    this.delayMs = delayMs;
  }

  async _wait() {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
  }

  async get(key) {
    await this._wait();
    this.gets.push(key);
    return this.map.has(key) ? this.map.get(key) : undefined;
  }

  async put(key, value) {
    await this._wait();
    const str = String(value);
    this.map.set(key, str);
    this.puts.push({ key, value: str });
  }

  async delete(key) {
    await this._wait();
    const existed = this.map.delete(key);
    this.deletes.push({ key, existed });
    return existed;
  }

  keys() {
    return Array.from(this.map.keys());
  }

  dump() {
    return Object.fromEntries(this.map);
  }
}

// Returns a mock AUTH_COORDINATOR namespace binding wired to a single AuthCoordinator instance,
// mirroring Cloudflare's "one object per idFromName" routing.
export function makeMockCoordinator({ delayMs = 0 } = {}) {
  const storage = new MockDoStorage({ delayMs });
  let instance = null;
  const instances = new Map();

  const binding = {
    idFromName(name) {
      return { name: String(name), toString: () => String(name) };
    },
    get(id) {
      const key = String(id && id.name ? id.name : id);
      if (!instances.has(key)) {
        instances.set(key, new AuthCoordinator({ storage, id }, {}));
      }
      instance = instances.get(key);
      return {
        fetch: (request) => instance.fetch(request),
      };
    },
  };

  return { binding, storage, instances };
}

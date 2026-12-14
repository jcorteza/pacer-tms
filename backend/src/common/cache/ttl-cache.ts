type Entry = { value: unknown; expiresAt: number };

/**
 * An in-memory cache whose entries expire, grouped so a write can clear what it changed. Like the rate limit
 * counters, it suits one backend instance: it isn't shared between instances and a restart empties it.
 */
export class TtlCache {
  /** In the order stored, so the first is the oldest. */
  private readonly entries = new Map<string, Entry>();
  private clears = 0;

  constructor(private readonly options: { maxEntries: number }) {}

  /** The stored value, or the result of `load`, kept for `ttlMs` from now. A failed load stores nothing. */
  async getOrLoad<T>(group: string, key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const id = entryId(group, key);
    const entry = this.entries.get(id);
    if (entry && Date.now() < entry.expiresAt) return entry.value as T;

    const clearsBefore = this.clears;
    const value = await load();
    // A clear during the load means the value may be from before a write.
    if (this.clears === clearsBefore) this.store(id, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  /** Clears everything, one group, or the keys in a group starting with `keyPrefix`. */
  clear(group?: string, keyPrefix = '') {
    this.clears++;
    if (group === undefined) return this.entries.clear();
    const prefix = entryId(group, keyPrefix);
    for (const id of this.entries.keys()) {
      if (id.startsWith(prefix)) this.entries.delete(id);
    }
  }

  private store(id: string, entry: Entry) {
    this.entries.delete(id);
    if (this.entries.size >= this.options.maxEntries) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(id, entry);
  }
}

const entryId = (group: string, key: string) => `${group}|${key}`;

/** The one cache the app shares. */
export const cache = new TtlCache({ maxEntries: 1000 });

/** Only what the API tests (test/cache.e2e-spec.ts) can't show; expiry and clearing on writes are covered there. */
import { TtlCache } from './ttl-cache.js';

const TTL = 60_000;

/** A loader that answers 1, then 2, and so on, so a stored value is easy to tell from a fresh one. */
function counter() {
  let calls = 0;
  return vi.fn(async () => ++calls);
}

/** A promise settled by hand, to hold a load open while something else happens. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const newCache = (maxEntries = 100) => new TtlCache({ maxEntries });

describe('TtlCache', () => {
  it("given a key prefix, clears only that group's matching keys", async () => {
    const cache = newCache();
    const first = counter();
    const eleventh = counter();
    await cache.getOrLoad('shifts', '1:2026-11-16', TTL, first);
    await cache.getOrLoad('shifts', '11:2026-11-16', TTL, eleventh);

    cache.clear('shifts', '1:');

    expect(await cache.getOrLoad('shifts', '1:2026-11-16', TTL, first)).toBe(2);
    expect(await cache.getOrLoad('shifts', '11:2026-11-16', TTL, eleventh)).toBe(1);
  });

  it('past the maximum, drops the entry stored longest ago', async () => {
    const cache = newCache(2);
    const loads = { a: counter(), b: counter(), c: counter() };
    const read = (key: keyof typeof loads) => cache.getOrLoad('items', key, TTL, loads[key]);

    await read('a');
    await read('b');
    await read('c');

    expect(await read('b')).toBe(1);
    expect(await read('c')).toBe(1);
    expect(await read('a')).toBe(2);
  });

  it('given a load that was already running when its group was cleared, does not store the result', async () => {
    const cache = newCache();
    const slow = deferred<string>();
    const reading = cache.getOrLoad('shifts', '1', TTL, () => slow.promise);

    cache.clear('shifts');
    slow.resolve('before the save');

    expect(await reading).toBe('before the save');
    expect(await cache.getOrLoad('shifts', '1', TTL, async () => 'after the save')).toBe('after the save');
  });

  it('given a failed load, passes the error on and tries again next time', async () => {
    const cache = newCache();

    await expect(cache.getOrLoad('items', '1', TTL, () => Promise.reject(new Error('down')))).rejects.toThrow('down');

    expect(await cache.getOrLoad('items', '1', TTL, async () => 'back')).toBe('back');
  });
});

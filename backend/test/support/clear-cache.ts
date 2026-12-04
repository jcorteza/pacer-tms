import { cache } from '../../src/common/cache/ttl-cache.js';

/** The database is emptied between tests, so what was cached from it has to go too. */
beforeEach(() => cache.clear());

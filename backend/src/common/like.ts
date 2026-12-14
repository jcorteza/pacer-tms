/** A search term for LIKE / ILIKE that matches it anywhere, with LIKE's own characters (`%`, `_`, `\`) taken literally. */
export const containing = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

import { containing } from './like.js';

describe('containing', () => {
  it('matches the term anywhere', () => {
    expect(containing('maple')).toBe('%maple%');
  });

  it.each([
    ['100%', '%100\\%%'],
    ['a_b', '%a\\_b%'],
    ['back\\slash', '%back\\\\slash%'],
  ])('given %j, takes LIKE’s own characters literally', (term, pattern) => {
    expect(containing(term)).toBe(pattern);
  });
});

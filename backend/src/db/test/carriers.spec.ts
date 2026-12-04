import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { carriers } from '../schema.js';
import { closeDatabase, createCarrier, db, expectPgError, resetDatabase } from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('carriers', () => {
  it.each(['usdot', 'mc'] as const)(
    'given a %s number, when the carrier is saved, then the number and its type are stored',
    async (fmcsaType) => {
      const carrier = await createCarrier({ fmcsaNumber: '998877', fmcsaType });
      expect(carrier.fmcsaNumber).toBe('998877');
      expect(carrier.fmcsaType).toBe(fmcsaType);
    },
  );

  it('given an FMCSA type other than usdot or mc, when saved, then it is rejected', async () => {
    await expectPgError(createCarrier({ fmcsaType: 'scac' as never }), '23514');
  });

  it('given no FMCSA number, when a carrier is saved, then it is rejected', async () => {
    await expectPgError(
      db.insert(carriers).values({
        name: 'No Number Freight',
        scac: 'NONF',
        contactName: 'C',
        contactPhone: '1',
        contactEmail: 'c@c.test',
        fmcsaType: 'mc',
      } as never),
      '23502',
    );
  });

  const valid = {
    name: 'Northline Haulage',
    scac: 'NLHL',
    contactName: 'Dana',
    contactPhone: '555-0100',
    contactEmail: 'dana@northline.test',
    fmcsaNumber: '2841107',
    fmcsaType: 'usdot' as const,
  };

  it('given only what is required, when saved, then it is not preferred, covers nothing and has no price', async () => {
    const [saved] = await db.insert(carriers).values(valid).returning();

    expect(saved).toMatchObject({
      preferred: false,
      modes: [],
      routes: [],
      serviceLevels: [],
      rate: null,
      rateUnit: null,
      minimumCharge: null,
    });
  });

  it('given no SCAC, as an airline may have none, when saved, then it is accepted', async () => {
    const [saved] = await db.insert(carriers).values({ ...valid, scac: null }).returning();

    expect(saved.scac).toBeNull();
  });

  it.each([
    ['a SCAC of one letter', { scac: 'N' }],
    ['a SCAC of five letters', { scac: 'NLHLX' }],
    ['a SCAC with a digit', { scac: 'NL1' }],
    ['an unknown mode', { modes: ['Teleport'] }],
    ['an unknown service level', { serviceLevels: ['overnight drone'] }],
    ['an unknown rate unit', { rate: '1.00', rateUnit: 'league' }],
    ['a rate with no unit', { rate: '1.00' }],
    ['a negative rate', { rate: '-1.00', rateUnit: 'mile' }],
    ['a negative minimum charge', { minimumCharge: '-5.00' }],
  ])('given %s, when saved, then it is rejected', async (_case, change) => {
    await expectPgError(db.insert(carriers).values({ ...valid, ...change } as never), '23514');
  });

  it('given a live carrier, when another takes its name in different capitals, then it is rejected', async () => {
    await createCarrier({ name: 'Northline Haulage' });

    await expectPgError(createCarrier({ name: 'NORTHLINE haulage' }), '23505');
  });
});

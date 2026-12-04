/**
 * How long each kind of data is cached. Every write Pacer makes clears what it changed, so a TTL only covers
 * changes Pacer never sees. Current status, access checks and the checks a save makes are never cached.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const TTL = {
  /** Items and sites: only Pacer writes them. */
  reference: 24 * HOUR,
  /** Carriers affect shipments under way, so changes made outside Pacer are picked up sooner. */
  carriers: 15 * MINUTE,
  /** Reporting lines and warehouse assignments belong to a third-party platform. */
  people: HOUR,
  /** Only a schedule save writes shifts. */
  shifts: 24 * HOUR,
  /** Comes from the stand-in for an HR integration, which doesn't tell Pacer of changes. */
  timeOff: 5 * MINUTE,
};

/** Groups cleared from outside the code that fills them. Resources use their entity type as their group. */
export const GROUPS = {
  team: 'team',
  staff: 'staff',
  shifts: 'shifts',
  timeOff: 'time-off',
};

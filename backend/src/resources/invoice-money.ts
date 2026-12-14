/** The money arithmetic of invoices, in whole cents, so a total is never off by a fraction. */

export const DAY_MS = 24 * 3_600_000;
/** A late fee is charged for each 30 days, or part of them, an invoice is late. */
export const LATE_FEE_PERIOD_MS = 30 * DAY_MS;

export const toCents = (amount: string) => Math.round(Number(amount) * 100);
export const fromCents = (cents: number) => (cents / 100).toFixed(2);

/** How many late-fee periods an invoice has run into by `now`: none until it is late, then one for each 30 days or part of them. */
export function periodsLate(deadline: Date, now: Date) {
  const late = now.getTime() - deadline.getTime();
  return late > 0 ? Math.ceil(late / LATE_FEE_PERIOD_MS) : 0;
}

/**
 * The late fee on an invoice: the company's monthly percentage of the adjusted total for each period it is late,
 * not compounding. Null when none has applied: it isn't late, it is paid, or the percentage is nothing.
 */
export function lateFeeOf(adjustedCents: number, deadline: Date, now: Date, percent: string, paid: boolean) {
  const months = paid ? 0 : periodsLate(deadline, now);
  const cents = Math.round((adjustedCents * Number(percent) * months) / 100);
  return months > 0 && cents > 0 ? { months, percent, amount: fromCents(cents), cents } : null;
}

/** An amount with a markup on it, to the cent. */
export const withMarkup = (cents: number, markupPercent: string) => Math.round(cents * (1 + Number(markupPercent) / 100));

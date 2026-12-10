/**
 * Each event registration is for one person. The organiser sets a flat
 * minimum amount for a registration; a guest may pay more than the minimum.
 */
export function minimumEventPayment(amount: number): number {
  return Math.max(0, Math.trunc(amount));
}

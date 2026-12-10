/**
 * Events charge a minimum per ticket rather than a fixed price. The organiser
 * sets the floor; a guest may pay more. The total floor scales with the number
 * of tickets on one registration, so a group cannot pay a single ticket's
 * minimum for several places.
 */
export function minimumEventPayment(pricePerTicket: number, guestCount: number): number {
  const price = Math.max(0, Math.trunc(pricePerTicket));
  const guests = Math.max(1, Math.trunc(guestCount));
  return price * guests;
}

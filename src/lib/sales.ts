// How a sale was paid, worded the same on every screen.

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The part of a sale that went on the customer's account instead of being paid. */
export const onCredit = (total: number, paid: number) => Math.max(0, cents(total - paid));

/** "Cash", "On credit", or "Cash, part credit". */
export function paidHow(method: string | null | undefined, total: number, paid: number) {
  if (onCredit(total, paid) <= 0) return method || "—";
  return paid > 0 && method ? `${method}, part credit` : "On credit";
}

// Reading how a stored sale was paid. Server-side only.

const LABEL = { CASH: "Cash", MOBILE_MONEY: "Mobile Money", CARD: "Card", SPLIT: "Split" } as const;

/** Include this in a sale query so `paidOn` has what it needs. */
export const PAYMENTS = { select: { method: true, amount: true } } as const;

/**
 * What was paid when the goods were sold. Only a sale to a customer can be left
 * unpaid; the rest of it is on their account.
 */
export function paidOn(s: {
  total: unknown;
  customerId: string | null;
  payments: { method: keyof typeof LABEL; amount: unknown }[];
}) {
  const total = Number(s.total);
  const paid = s.customerId ? Math.round(s.payments.reduce((a, p) => a + Number(p.amount), 0) * 100) / 100 : total;
  return { total, paid, method: s.payments[0] ? LABEL[s.payments[0].method] : null };
}

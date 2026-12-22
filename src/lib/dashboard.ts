// What GET /api/dashboard returns.

export interface DashboardData {
  /** Money rung up at the till: tax included, before refunds. Same as Reports. */
  salesToday: { amount: number; count: number; previous: number }; // previous: yesterday up to this time
  salesMonth: { amount: number; count: number; previous: number }; // previous: same days last month
  /** This month's profit and loss. Same as Finance. */
  month: { revenue: number; expenses: number; net: number; previousExpenses: number; previousNet: number };
  /** All sales ever recorded, before tax and after returns. */
  allTime: { revenue: number; since: string | null };
  stock: { value: number; low: number; out: number; products: number };
  orders: { pending: number; value: number; overdue: number };
  week: { day: string; sales: number; net: number }[]; // the last 7 days, today last
  categories: { name: string; amount: number }[]; // this month, largest first
  recent: {
    id: string;
    reference: string;
    soldBy: string;
    method: string;
    itemCount: number;
    at: string; // ISO
    total: number;
  }[];
}

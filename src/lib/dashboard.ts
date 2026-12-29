// What GET /api/dashboard returns, and how sales this device hasn't sent yet are added to it.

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
    waiting?: boolean; // not sent to the server yet
  }[];
}

/** A sale made on this device that the figures above don't include yet. */
export interface UnsentSale {
  id: string;
  reference: string;
  soldBy: string;
  method: string;
  at: string; // ISO
  day: string; // the same moment as a local date, YYYY-MM-DD
  total: number;
  revenue: number; // before tax, after discount
  cost: number;
  items: { category: string; quantity: number; amount: number }[];
  waiting: boolean;
}

/**
 * The figures as they stand now on this device. Saved figures can be from an
 * earlier day, so "today" and "this month" start again at zero when they are.
 */
export function currentDashboard(data: DashboardData, today: string, unsent: UnsentSale[]): DashboardData {
  const readOn = data.week[data.week.length - 1]?.day ?? today;
  // Already counted by the server, though its answer never got here.
  const known = new Set(data.recent.map((s) => s.id));
  const extra = unsent.filter((s) => !known.has(s.id));
  if (readOn === today && extra.length === 0) return data;

  const sameMonth = readOn.slice(0, 7) === today.slice(0, 7);
  const add = (list: UnsentSale[], of: (s: UnsentSale) => number) => list.reduce((a, s) => a + of(s), 0);
  const onDay = (day: string) => extra.filter((s) => s.day === day);
  const thisMonth = extra.filter((s) => s.day.slice(0, 7) === today.slice(0, 7));

  const zero = { amount: 0, count: 0, previous: 0 };
  const salesToday = readOn === today ? data.salesToday : zero;
  const salesMonth = sameMonth ? data.salesMonth : zero;
  const month = sameMonth ? data.month : { revenue: 0, expenses: 0, net: 0, previousExpenses: 0, previousNet: 0 };
  const revenue = add(thisMonth, (s) => s.revenue);
  const cost = add(thisMonth, (s) => s.cost);

  const categories = new Map((sameMonth ? data.categories : []).map((c) => [c.name, c.amount]));
  for (const i of thisMonth.flatMap((s) => s.items)) categories.set(i.category, (categories.get(i.category) ?? 0) + i.amount);

  const lastDay = new Date(`${today}T00:00:00Z`).getTime();
  return {
    ...data,
    salesToday: {
      ...salesToday,
      amount: salesToday.amount + add(onDay(today), (s) => s.total),
      count: salesToday.count + onDay(today).length,
    },
    salesMonth: {
      ...salesMonth,
      amount: salesMonth.amount + add(thisMonth, (s) => s.total),
      count: salesMonth.count + thisMonth.length,
    },
    month: {
      ...month,
      revenue: month.revenue + revenue,
      expenses: month.expenses + cost, // the cost of goods sold is one of the expenses
      net: month.net + revenue - cost,
    },
    allTime: {
      revenue: data.allTime.revenue + add(extra, (s) => s.revenue),
      since: data.allTime.since ?? extra[0]?.at ?? null,
    },
    stock: { ...data.stock, value: data.stock.value - add(extra, (s) => s.cost) },
    week: Array.from({ length: 7 }, (_, i) => {
      const day = new Date(lastDay - (6 - i) * 86_400_000).toISOString().slice(0, 10);
      const d = data.week.find((w) => w.day === day);
      return {
        day,
        sales: (d?.sales ?? 0) + add(onDay(day), (s) => s.total),
        net: (d?.net ?? 0) + add(onDay(day), (s) => s.revenue - s.cost),
      };
    }),
    categories: [...categories].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    recent: [
      ...extra.map((s) => ({
        id: s.id, reference: s.reference, soldBy: s.soldBy, method: s.method, at: s.at, total: s.total, waiting: s.waiting,
        itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
      })),
      ...data.recent,
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8),
  };
}

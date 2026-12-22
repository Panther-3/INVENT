"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCurrency } from "@/lib/utils";

const COLORS = ["#10a37f", "#3b82f6", "#f59e0b", "#a855f7"];
const OTHER = "#64748b";

/** Share of sales by category: the four largest, and everything else as "Other". */
export function CategoryChart({ data }: { data: { name: string; amount: number }[] }) {
  const top = data.slice(0, COLORS.length).map((c, i) => ({ ...c, color: COLORS[i] }));
  const rest = data.slice(COLORS.length);
  const slices =
    rest.length > 0
      ? [...top, { name: `Other (${rest.length})`, amount: rest.reduce((a, c) => a + c.amount, 0), color: OTHER }]
      : top;

  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie data={slices} dataKey="amount" nameKey="name" innerRadius={58} outerRadius={96} stroke="#fff" strokeWidth={2}>
            {slices.map((s) => (
              <Cell key={s.name} fill={s.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(v: number) => formatCurrency(v)}
            contentStyle={{ borderRadius: 10, border: "1px solid hsl(220 13% 91%)", fontSize: 12 }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="mt-4 space-y-2">
        {slices.map((s) => (
          <div key={s.name} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="font-medium tabular-nums">{formatCurrency(s.amount)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

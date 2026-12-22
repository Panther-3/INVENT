"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { parseDay } from "@/lib/date-range";
import type { DashboardData } from "@/lib/dashboard";
import { formatCompact, formatCurrency } from "@/lib/utils";

export const SALES_COLOR = "#0f9e8f";
export const PROFIT_COLOR = "#3b82f6";
const AXIS = "hsl(215 16% 47%)";
const GRID = "hsl(220 13% 91%)";

/** Sales and net profit per day. A day can lose money, so profit may go below zero. */
export function SalesChart({ data }: { data: DashboardData["week"] }) {
  const points = data.map((d) => ({
    ...d,
    label: parseDay(d.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" }),
  }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={points} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke={AXIS} />
        <YAxis
          tickLine={false}
          axisLine={false}
          fontSize={12}
          stroke={AXIS}
          width={52}
          tickFormatter={(v: number) => `${v < 0 ? "-" : ""}₵${formatCompact(Math.abs(v))}`}
        />
        <ReferenceLine y={0} stroke={AXIS} strokeOpacity={0.4} />
        <Tooltip
          formatter={(v: number) => formatCurrency(v)}
          labelStyle={{ color: "hsl(222 47% 11%)", fontWeight: 600 }}
          itemStyle={{ color: "hsl(222 47% 11%)" }}
          contentStyle={{
            borderRadius: 10,
            border: `1px solid ${GRID}`,
            fontSize: 12,
            boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
          }}
        />
        <Area type="linear" dataKey="sales" name="Sales" stroke={SALES_COLOR} strokeWidth={2} fill={SALES_COLOR} fillOpacity={0.12} />
        <Area type="linear" dataKey="net" name="Net profit" stroke={PROFIT_COLOR} strokeWidth={2} fill={PROFIT_COLOR} fillOpacity={0.1} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

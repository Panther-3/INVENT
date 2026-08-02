"use client";

import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Legend,
  Line,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { financialMonthly } from "@/lib/mock-data";

const GRID = "hsl(220 13% 91%)";
const AXIS = "hsl(215 16% 47%)";
const EMERALD = "hsl(160 84% 39%)";
const ROSE = "hsl(0 72% 51%)";
const INK = "hsl(222 47% 11%)";

const tooltipStyle = {
  borderRadius: 10,
  border: `1px solid ${GRID}`,
  fontSize: 12,
  boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
};

const compact = (v: number) => `₵${(v / 1000).toFixed(0)}k`;

/** Income vs expenses (bars) with net profit overlaid as a line. */
export function CashflowChart() {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={financialMonthly} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke={AXIS} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} stroke={AXIS} width={48} tickFormatter={compact} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `₵${v.toLocaleString()}`} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="revenue" name="Revenue" fill={EMERALD} radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="expenses" name="Expenses" fill={ROSE} radius={[4, 4, 0, 0]} maxBarSize={28} fillOpacity={0.75} />
        <Line dataKey="net" name="Net profit" stroke={INK} strokeWidth={2} dot={{ r: 3 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Net profit margin (%) trend. */
export function MarginChart() {
  const data = financialMonthly.map((m) => ({
    month: m.month,
    margin: Number(((m.net / m.revenue) * 100).toFixed(1)),
  }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="gMargin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={EMERALD} stopOpacity={0.35} />
            <stop offset="100%" stopColor={EMERALD} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke={AXIS} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} stroke={AXIS} width={40} unit="%" />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `${v}%`} />
        <Area type="monotone" dataKey="margin" stroke={EMERALD} strokeWidth={2} fill="url(#gMargin)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

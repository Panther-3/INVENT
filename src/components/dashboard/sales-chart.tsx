"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { salesTrend } from "@/lib/mock-data";

export function SalesChart() {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={salesTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
        <defs>
          <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(160 84% 39%)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="hsl(160 84% 39%)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gProfit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(217 91% 60%)" stopOpacity={0.25} />
            <stop offset="100%" stopColor="hsl(217 91% 60%)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(215 16% 47%)" />
        <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="hsl(215 16% 47%)" width={48} />
        <Tooltip
          contentStyle={{
            borderRadius: 10,
            border: "1px solid hsl(220 13% 91%)",
            fontSize: 12,
            boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
          }}
        />
        <Area type="monotone" dataKey="sales" stroke="hsl(160 84% 39%)" strokeWidth={2} fill="url(#gSales)" />
        <Area type="monotone" dataKey="profit" stroke="hsl(217 91% 60%)" strokeWidth={2} fill="url(#gProfit)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

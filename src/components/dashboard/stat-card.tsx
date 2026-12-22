import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  delta?: number | null; // percentage change; null or missing: nothing to compare with
  deltaHint?: string; // what the change is measured against
  invert?: boolean; // a rise is bad (expenses)
  sub?: string;
  icon: LucideIcon;
  tone?: "brand" | "success" | "warning" | "destructive";
}

const toneMap = {
  brand: "bg-brand/10 text-brand",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

export function StatCard({ label, value, delta, deltaHint, invert, sub, icon: Icon, tone = "brand" }: StatCardProps) {
  const up = (delta ?? 0) >= 0;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", toneMap[tone])}>
          <Icon className="size-5" />
        </div>
        {delta != null && (
          <div className="text-right text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-medium",
                up !== !!invert ? "text-success" : "text-destructive"
              )}
            >
              {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
              {Math.abs(delta).toLocaleString("en-US", { maximumFractionDigits: 1 })}%
            </span>
            {deltaHint && <p className="text-muted-foreground">{deltaHint}</p>}
          </div>
        )}
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

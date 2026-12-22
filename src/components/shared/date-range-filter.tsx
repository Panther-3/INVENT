"use client";

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { DEFAULT_FILTER, PRESETS, isUsableDay, type DateFilter } from "@/lib/date-range";
import { cn } from "@/lib/utils";

const inputClass = "rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground";

/** Preset periods plus a From/To picker. Choosing only one date shows that single day. */
export function DateRangeFilter({ value, onChange }: { value: DateFilter; onChange: (v: DateFilter) => void }) {
  const { preset, from, to } = value;
  // What is in the boxes, which may be half-typed. Only complete dates are applied.
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  useEffect(() => setDraftFrom(from), [from]);
  useEffect(() => setDraftTo(to), [to]);
  const custom = (f: string, t: string) =>
    onChange(f || t ? { preset: "custom", from: f || t, to: t || f } : DEFAULT_FILTER);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3 print:hidden lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.value}
            onClick={() => onChange({ preset: p.value, from: "", to: "" })}
            aria-pressed={preset === p.value}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              preset === p.value
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          From
          <input
            type="date"
            value={draftFrom}
            min="2000-01-01"
            max="2099-12-31"
            onChange={(e) => {
              const f = e.target.value;
              setDraftFrom(f);
              if (f && !isUsableDay(f)) return; // still typing
              // A new start on or after the current end means "just this day".
              custom(f, preset === "custom" && from !== to && to > f ? to : f);
            }}
            className={inputClass}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          To
          <input
            type="date"
            value={draftTo}
            min={from || "2000-01-01"}
            max="2099-12-31"
            onChange={(e) => {
              const t = e.target.value;
              setDraftTo(t);
              if (t && !isUsableDay(t)) return; // still typing
              custom(from, t);
            }}
            className={inputClass}
          />
        </label>
        {preset === "custom" && (
          <button
            onClick={() => onChange(DEFAULT_FILTER)}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

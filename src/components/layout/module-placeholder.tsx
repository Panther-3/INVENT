import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

interface ModulePlaceholderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  planned: string[];
}

export function ModulePlaceholder({ title, description, icon: Icon, planned }: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      <Card className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <Icon className="size-7" />
        </div>
        <div className="max-w-md">
          <h2 className="text-lg font-semibold">This module is scaffolded, not built yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The route, navigation, and layout are wired up. Here&apos;s what belongs here next:
          </p>
        </div>
        <ul className="grid max-w-lg gap-2 text-left text-sm sm:grid-cols-2">
          {planned.map((item) => (
            <li key={item} className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
              <span className="mt-1 size-1.5 shrink-0 rounded-full bg-brand" />
              {item}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

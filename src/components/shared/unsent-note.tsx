"use client";

import { useConnected } from "@/hooks/use-connected";
import { useUnsent } from "@/hooks/use-unsent";
import { useAuthStore } from "@/store/auth-store";

const MONEY = ["sale", "return", "expense", "payment", "order.create"];

/** On pages of saved figures: what this person recorded offline isn't in them yet. */
export function UnsentNote() {
  const userId = useAuthStore((s) => s.user?.id);
  const connected = useConnected();
  const count = useUnsent(userId, 0).queue.filter((i) => MONEY.includes(i.type)).length;
  if (connected || count === 0) return null;
  return (
    <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
      {count === 1 ? "1 record you made offline isn't" : `${count} records you made offline aren't`} in these figures yet.{" "}
      {count === 1 ? "It is" : "They are"} added when the connection returns.
    </p>
  );
}

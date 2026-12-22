"use client";

import { QueryState } from "@/components/shared/query-state";
import { refreshProducts, useSyncStatus } from "@/lib/offline/sync";

/** Shown until this device has received the product list for the first time. */
export function ProductsLoading() {
  const reachable = useSyncStatus((s) => s.reachable);
  return (
    <QueryState
      error={reachable ? null : new Error("This device hasn't downloaded the products yet and the server can't be reached.")}
      onRetry={() => void refreshProducts()}
    />
  );
}

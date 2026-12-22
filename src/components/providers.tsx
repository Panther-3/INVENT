"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Ask the server even when the browser reports no internet: it may be on
          // this computer or the shop's own network, where it still answers.
          mutations: { networkMode: "always" },
          queries: {
            networkMode: "always",
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
            gcTime: 24 * 60 * 60_000, // offline, figures can't be fetched again, so don't drop them
          },
        },
      })
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

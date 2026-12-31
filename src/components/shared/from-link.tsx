"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

function Reader({ onLink }: { onLink: (get: (key: string) => string | null) => void }) {
  const params = useSearchParams();
  useEffect(() => {
    if (params.size === 0) return;
    onLink((key) => params.get(key));
    // Taken off the address so the same link works again. Done without the
    // router, which would reload the page when there is no connection.
    window.history.replaceState(null, "", window.location.pathname);
  }, [params, onLink]);
  return null;
}

/** Hands over what a link asked for, such as /customers?open=… `onLink` must not change between renders. */
export function FromLink({ onLink }: { onLink: (get: (key: string) => string | null) => void }) {
  return (
    <Suspense fallback={null}>
      <Reader onLink={onLink} />
    </Suspense>
  );
}

/** Open a link inside the app, also when it points at the page already open and there is no connection. */
export function useGo() {
  const router = useRouter();
  const pathname = usePathname();
  return (href: string) => {
    if (href.split("?")[0] === pathname) window.history.pushState(null, "", href);
    else router.push(href);
  };
}

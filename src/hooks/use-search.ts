"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { search, type Found, type Searchable } from "@/lib/search";

/** The part of a list that matches what is typed. `get` must come from outside the component. */
export function useSearch<T extends object>(
  list: T[],
  query: string,
  get: (item: T) => Searchable,
  { rank = false, near = true }: { rank?: boolean; near?: boolean } = {}
): Found<T> {
  return useMemo(() => search(list, query, get, { rank, near }), [list, query, get, rank, near]);
}

/** What was typed, once typing has paused. */
export function usePaused(value: string, wait = 250): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setPaused(value), wait);
    return () => clearTimeout(timer);
  }, [value, wait]);
  return paused;
}

/** Arrow keys and Enter for a list under a search box. `reset` is the text: a new search starts at the top. */
export function useListKeys(count: number, reset: string, onPick: (index: number) => void) {
  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [reset]);
  const index = Math.min(active, Math.max(0, count - 1));
  function onKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || count === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((index + (e.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onPick(index);
    }
  }
  return { active: index, setActive, onKeyDown };
}

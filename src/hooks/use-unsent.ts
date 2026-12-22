"use client";

import { useEffect, useRef, useState } from "react";
import { discarded, onQueueChange, queueItems, type QueueItem } from "@/lib/offline/queue";

/**
 * This user's changes that the figures on screen don't include yet.
 *
 * `figuresAt` is when those figures were read. A change that has just been sent
 * leaves the queue a moment before new figures arrive; it is still listed until
 * they do, so totals never dip and come back.
 */
export function useUnsent(userId: string | undefined, figuresAt: number) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [justSent, setJustSent] = useState<{ item: QueueItem; at: number }[]>([]);
  const last = useRef<QueueItem[]>([]);

  useEffect(() => {
    const read = () => {
      const all = queueItems().filter((i) => i.userId === userId);
      const now = all.filter((i) => !i.rejected);
      const gone = last.current.filter((i) => !all.some((x) => x.id === i.id) && !discarded.has(i.id)).map((item) => ({ item, at: Date.now() }));
      if (gone.length) setJustSent((s) => [...s, ...gone]);
      last.current = now;
      setQueue(now);
    };
    last.current = [];
    setJustSent([]);
    read();
    return onQueueChange(read);
  }, [userId]);

  useEffect(() => {
    setJustSent((s) => (s.some((x) => x.at <= figuresAt) ? s.filter((x) => x.at > figuresAt) : s));
  }, [figuresAt]);

  return { queue, justSent };
}

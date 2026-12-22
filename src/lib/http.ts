"use client";

import { sessionEnded } from "@/lib/session-client";

/** GET JSON from our API, throwing the server's own message on failure. */
export async function getJson<T>(url: string): Promise<T> {
  return send<T>("GET", url);
}

/** Call our API and return its JSON, or throw an Error carrying the server's message. */
export async function send<T = unknown>(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check the connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) sessionEnded();
  if (!res.ok) throw new Error(data?.error ?? `Server error ${res.status}.`);
  return data as T;
}

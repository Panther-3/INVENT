"use client";

import { sessionEnded } from "@/lib/session-client";

/** The server gave no usable answer, so whether the request was carried out is unknown. */
export class ServerUnreachable extends Error {}

const TIMEOUT = 30_000;

/** GET JSON from our API, throwing the server's own message on failure. */
export async function getJson<T>(url: string): Promise<T> {
  return send<T>("GET", url);
}

/** Call our API and return its JSON, or throw an Error carrying the server's message. */
export async function send<T = unknown>(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown, timeout = TIMEOUT): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ServerUnreachable("Can't reach the server. Check the connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) sessionEnded();
  if (res.status >= 502) throw new ServerUnreachable(data?.error ?? "Can't reach the server. Check the connection and try again.");
  if (!res.ok) throw new Error(data?.error ?? `Server error ${res.status}.`);
  return data as T;
}

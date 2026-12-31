// How every search box in the app matches, on the device and on the server.
//
// Every word typed must be found somewhere in the record, in any order. Capital
// letters, accents, dashes and spaces don't matter: "brk003" finds BRK-003 and
// "+233 24 555 0101" finds 024 555 0101.

import type { ReturnRecord } from "@/lib/returns";
import type { Role } from "@/types";

const PLAIN: Record<string, string> = { ɛ: "e", ɔ: "o", ŋ: "n", ɖ: "d", ƒ: "f", ɣ: "g", ʋ: "v", ɩ: "i", ʊ: "u" };

/** Lower case, without accents, with Ghanaian letters as people type them on an ordinary keyboard. */
export const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[ɛɔŋɖƒɣʋɩʊ]/g, (c) => PLAIN[c]);

/** Letters and digits only. */
export const squash = (s: string) => fold(s).replace(/[^\p{L}\p{N}]/gu, "");

/** A phone number's digits, written the local way. */
export const phoneDigits = (s: string) => s.replace(/\D/g, "").replace(/^(?:00)?233(?=\d{7,})/, "0");

const pad = (n: number) => `${n}`.padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export interface Term {
  text: string;
  tight: string; // letters and digits only
  /** Short pieces would match by chance across two words, so those need the text itself. */
  loose: boolean;
  /** A whole day, such as "1 march 2024", which must not find the 21st. */
  day?: boolean;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAY_MONTH = /(^|\s)(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})(?:[\s,-]+(\d{4}))?(?=\s|$)/g;
const MONTH_DAY = /(^|\s)([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{4}))?(?=\s|$)/g;
const NUMBERS = /(^|\s)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?=\s|$)/g;

/** Takes the dates out of a search, written as `dateWords` writes them. */
function takeDays(q: string): { rest: string; days: string[] } {
  const days: string[] = [];
  const named = (all: string, day: string, word: string, year?: string) => {
    const month = MONTHS.find((m) => m.startsWith(word) || (word === "sept" && m === "september"));
    if (!month || +day < 1 || +day > 31) return all;
    days.push(`${+day} ${month} ${year ?? ""}`);
    return " ";
  };
  const rest = q
    .replace(DAY_MONTH, (all, _, day, word, year) => named(all, day, word, year))
    .replace(MONTH_DAY, (all, _, word, day, year) => named(all, day, word, year))
    .replace(NUMBERS, (all, _, day, month, year) => {
      if (+day < 1 || +day > 31 || +month < 1 || +month > 12) return all;
      days.push(`${pad(+day)}/${pad(+month)}/${year.length === 2 ? `20${year}` : year}`);
      return " ";
    });
  return { rest, days };
}

/** The words of a search. "today" is `now`'s date, which the server passes as the shop's. */
export function termsOf(query: string, now = new Date()): Term[] {
  const typed = fold(query.slice(0, 100)).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  const { rest: q, days } = takeDays(typed);
  // A whole phone number is one word, however it is spaced.
  const words =
    /^[+\d\s()-]+$/.test(q) && !/^\d{4}-\d\d-\d\d$/.test(q) && q.replace(/\D/g, "").length >= 9
      ? [phoneDigits(q)]
      : q
          .replace(/(^|\s)(?:gh₵|gh¢|ghs|₵)\s*(?=\d)/g, "$1") // GH₵48.41
          .replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1") // 1,250.00
          .split(/\s+/);
  const day = (back: number) => isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  const found: Term[] = words
    .map((w) => (w === "today" ? day(0) : w === "yesterday" ? day(1) : w))
    .map((text) => {
      const tight = squash(text);
      return { text, tight, loose: /\d/.test(tight) ? tight.length >= 3 : tight.length >= 5 };
    })
    .filter((t) => t.tight);
  return [...days.map((text) => ({ text, tight: squash(text), loose: false, day: true })), ...found].slice(0, 8);
}

/** What can be searched in a record. */
export interface Searchable {
  /** What people call it, the main name first. Close spellings are looked for here. */
  names: (string | null | undefined)[];
  codes?: (string | null | undefined)[];
  phones?: (string | null | undefined)[];
  other?: (string | null | undefined)[];
  amounts?: (number | null | undefined)[];
  dates?: (string | null | undefined)[]; // ISO, or YYYY-MM-DD
}

interface Prepared {
  text: string;
  tight: string;
  first: string;
  words: string[];
  codes: string[];
  amounts: string[];
}

const some = (list?: (string | null | undefined)[]) => (list ?? []).filter((s): s is string => !!s && s !== "—");

/** "28 Dec 2026", "28 December", "28/12/2026" and "2026-12-28" all find the day. */
export function dateWords(value: string): string {
  const d = /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const month = d.toLocaleDateString("en-GB", { month: "long" }).toLowerCase();
  const [day, m, y] = [d.getDate(), d.getMonth() + 1, d.getFullYear()];
  return `${day} ${month} ${y} ${pad(day)}/${pad(m)}/${y} ${day}/${m}/${y} ${isoDay(d)}`;
}

function prepare(s: Searchable): Prepared {
  const names = some(s.names).map(fold);
  const codes = some(s.codes).map(fold);
  const phones = some(s.phones);
  const plain = [...names, ...codes, ...phones.map(fold), ...some(s.other).map(fold)];
  return {
    text: ` ${[...plain, ...some(s.dates).map(dateWords)].join(" \n ")} `,
    tight: `|${[...plain.map(squash), ...phones.map(phoneDigits)].join("|")}|`,
    first: names[0] ?? "",
    words: [...new Set(names.flatMap((n) => n.split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3))],
    codes: codes.map(squash),
    amounts: (s.amounts ?? []).filter((a): a is number => a != null).map((a) => Math.abs(a).toFixed(2)),
  };
}

/** "48" finds 48.41 but not 148.41; "48.4" finds 48.41. */
const amountHit = (amount: string, term: string) =>
  /^\d+(\.\d{0,2})?$/.test(term) && (term.includes(".") ? amount.startsWith(term) : amount.split(".")[0] === term);

const hit = (p: Prepared, t: Term) =>
  t.day ? p.text.includes(` ${t.text}`) : p.text.includes(t.text) || (t.loose && p.tight.includes(t.tight)) || p.amounts.some((a) => amountHit(a, t.text));

/** 0 when it doesn't match, higher the more likely it is what was meant. */
function score(p: Prepared, terms: Term[], whole: string): number {
  if (!terms.every((t) => hit(p, t))) return 0;
  if (p.codes.includes(whole)) return 100;
  if (squash(p.first) === whole) return 95;
  if (p.first.startsWith(terms.map((t) => t.text).join(" "))) return 80;
  const starts = (t: Term) => {
    for (let at = p.first.indexOf(t.text); at >= 0; at = p.first.indexOf(t.text, at + 1)) {
      if (at === 0 || !/[\p{L}\p{N}]/u.test(p.first[at - 1])) return true;
    }
    return false;
  };
  if (terms.every(starts)) return 65;
  if (p.codes.some((c) => c.startsWith(whole))) return 60;
  if (terms.every((t) => p.first.includes(t.text))) return 50;
  return 20;
}

/** Letters added, missing, wrong or swapped between two words. */
function typos(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

/** How far a record is from what was typed, or null when it isn't close. */
function distance(p: Prepared, terms: Term[]): number | null {
  let total = 0;
  for (const t of terms) {
    if (hit(p, t)) continue;
    // A code or a number is right or wrong; only words get misspelt.
    if (t.tight.length < 4 || /\d/.test(t.tight)) return null;
    const max = t.tight.length < 5 ? 1 : 2;
    const best = Math.min(
      ...p.words
        .filter((w) => w[0] === t.tight[0])
        // Also against the start of longer words, for a search typed only half way.
        .flatMap((w) => [w, w.slice(0, t.tight.length)])
        .map((w) => typos(t.tight, w, max)),
      max + 1
    );
    if (best > max) return null;
    total += best;
  }
  return total;
}

// Preparing a record is the slow part, so it is done once for each record and use.
const cache = new WeakMap<object, WeakMap<object, Prepared>>();
function prepared<T extends object>(item: T, get: (item: T) => Searchable): Prepared {
  let mine = cache.get(get);
  if (!mine) cache.set(get, (mine = new WeakMap()));
  let p = mine.get(item);
  if (!p) mine.set(item, (p = prepare(get(item))));
  return p;
}

export interface Found<T> {
  items: T[];
  /** Nothing matched as typed; these are spelt nearly the same. */
  close: boolean;
}

/**
 * The records that match. `rank` puts the likeliest first; otherwise they stay in
 * the order given. `near` falls back to close spellings when nothing matches.
 * `get` must be defined outside the component: it is what results are remembered by.
 */
export function search<T extends object>(
  list: T[],
  query: string,
  get: (item: T) => Searchable,
  { rank = false, near = true }: { rank?: boolean; near?: boolean } = {}
): Found<T> {
  const terms = termsOf(query);
  if (terms.length === 0) return { items: query.trim() ? [] : list, close: false };
  const whole = terms.map((t) => t.tight).join("");
  const scored = list.map((item) => ({ item, n: score(prepared(item, get), terms, whole) })).filter((x) => x.n > 0);
  if (scored.length > 0) {
    if (rank) scored.sort((a, b) => b.n - a.n);
    return { items: scored.map((x) => x.item), close: false };
  }
  if (!near) return { items: [], close: false };
  const guesses = list.flatMap((item) => {
    const d = distance(prepared(item, get), terms);
    return d === null ? [] : [{ item, d }];
  });
  const best = Math.min(...guesses.map((g) => g.d));
  return { items: guesses.filter((g) => g.d === best).map((g) => g.item), close: guesses.length > 0 };
}

/** The one record with exactly this code, as a barcode scanner types it. */
export function byCode<T>(list: T[], typed: string, codes: (item: T) => (string | null | undefined)[]): T | null {
  const code = squash(typed);
  if (!code) return null;
  const found = list.filter((item) => some(codes(item)).some((c) => squash(c) === code));
  return found.length === 1 ? found[0] : null;
}

// ---- What GET /api/search returns -----------------------------------------

/** A sale with everything its receipt needs. */
export interface FoundSale {
  id: string;
  reference: string;
  at: string;
  method: string | null;
  cashier: string;
  customer: { id?: string; name: string; phone?: string } | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  lines: { name: string; quantity: number; unitPrice: number }[];
  waiting?: boolean; // not sent to the server yet
}

export interface FoundPayment {
  id: string;
  at: string;
  type: "CUSTOMER" | "SUPPLIER";
  partyId: string | null;
  party: string;
  reference: string | null;
  method: string | null;
  amount: number;
  waiting?: boolean;
}

export interface FoundExpense {
  id: string;
  at: string;
  category: string;
  description: string;
  method: string | null;
  amount: number;
  waiting?: boolean;
}

export interface FoundUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface SearchResults {
  sales: FoundSale[];
  returns: ReturnRecord[];
  payments: FoundPayment[];
  expenses: FoundExpense[];
  team: FoundUser[];
}

export const paymentNumber = (id: string) => `PAY-${id.slice(-6).toUpperCase()}`;

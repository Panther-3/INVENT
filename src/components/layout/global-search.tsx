"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  Boxes, Check, ClipboardList, CornerDownLeft, FileText, Loader2, Receipt as ReceiptIcon, ShoppingCart,
  Truck, Undo2, UserRound, Users, Wallet, WifiOff, type LucideIcon,
} from "lucide-react";
import { ReceiptModal, type Receipt } from "@/components/cart/receipt-modal";
import { useGo } from "@/components/shared/from-link";
import { CloseNote, SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { customerPaymentsQuery, useCustomers, useSuppliersData } from "@/hooks/use-accounts";
import { useConnected } from "@/hooks/use-connected";
import { documentsQuery } from "@/hooks/use-documents";
import type { DbSale } from "@/hooks/use-finance";
import { paidOf } from "@/hooks/use-my-sales";
import { useListKeys, usePaused } from "@/hooks/use-search";
import { useUnsent } from "@/hooks/use-unsent";
import type { CustomerAccount } from "@/lib/accounts";
import { COMPANY_NAME } from "@/lib/brand";
import { toInputValue } from "@/lib/date-range";
import { foldersFor, isSavedReceipt, type DocumentList } from "@/lib/documents";
import type { FinanceData } from "@/lib/finance";
import { getJson } from "@/lib/http";
import type { MySalesData } from "@/lib/my-sales";
import type { QueueItem } from "@/lib/offline/queue";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { returnNumber, type ReturnLine, type ReturnRecord } from "@/lib/returns";
import { onCredit } from "@/lib/sales";
import {
  fold, paymentNumber, search, termsOf,
  type FoundExpense, type FoundPayment, type FoundSale, type FoundUser, type Searchable, type SearchResults,
} from "@/lib/search";
import {
  customerText, documentText, expenseText, orderText, paymentText, personText, productText, returnText, saleText, supplierText,
  type OrderRow,
} from "@/lib/searchable";
import { useAuthStore } from "@/store/auth-store";
import { useCartStore } from "@/store/cart-store";
import { useProductsStore } from "@/store/products-store";
import { useUIStore } from "@/store/ui-store";
import type { Role } from "@/types";
import { cn, formatCurrency, formatNumber, formatPastTime } from "@/lib/utils";
import { navItems, type NavItem } from "./nav-config";

const FEW = 5; // shown of each kind until "Show more"
const LIST_ID = "global-search-results";

// Other words people use for a page.
const PAGE_WORDS: Record<string, string[]> = {
  "/dashboard": ["home", "overview", "today"],
  "/inventory": ["stock", "products", "goods", "items", "prices", "barcode"],
  "/pos": ["pos", "till", "sell", "sales", "cart", "checkout"],
  "/returns": ["refunds", "return goods"],
  "/customers": ["debts", "credit", "owing", "debtors", "payments received"],
  "/suppliers": ["purchase orders", "deliveries", "vendors"],
  "/finance": ["expenses", "income", "profit and loss", "transactions", "money"],
  "/reports": ["tax", "sales report", "stock valuation", "print"],
  "/documents": ["receipts", "invoices", "files", "manuals", "policies", "contracts"],
  "/settings": ["users", "team", "logins", "passwords", "logo", "roles", "permissions", "business profile", "currency"],
};
const pageText = (n: NavItem): Searchable => ({ names: [n.label, ...(PAGE_WORDS[n.href] ?? [])] });

/** The search at the top of every page. Press / or Ctrl+K to jump to it. */
export function GlobalSearch() {
  const { searchOpen: open, searchText: text, openSearch, setSearchText, closeSearch } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const keys = useRef<{ onKeyDown: (e: React.KeyboardEvent) => void; active: string } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [active, setActive] = useState("");

  // Opened by its button or from another page: ready to type.
  useEffect(() => {
    if (open && document.activeElement !== input.current) input.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null;
      const typing = !!at?.closest?.("input, textarea, select, [contenteditable=true]");
      const jump = (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey);
      // A panel or receipt on top of the page keeps the keyboard.
      if (!jump || document.querySelector('aside[role="dialog"].translate-x-0, .receipt-root')) return;
      e.preventDefault();
      openSearch();
      input.current?.focus();
      input.current?.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openSearch]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && closeSearch();
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, closeSearch]);

  // Nobody sees what the person before them searched for.
  useEffect(() => {
    setSearchText("");
    closeSearch();
  }, [user?.id, setSearchText, closeSearch]);

  function finish() {
    setSearchText("");
    closeSearch();
    input.current?.blur();
  }

  return (
    <>
      <div
        ref={box}
        className={cn(
          "sm:relative sm:inset-auto sm:flex sm:max-w-md sm:flex-1 sm:bg-transparent sm:px-0",
          // On a phone it covers the bar while in use.
          open ? "absolute inset-0 z-10 flex items-center gap-2 bg-background px-3" : "hidden"
        )}
      >
        <SearchInput
          ref={input}
          value={text}
          onChange={setSearchText}
          placeholder="Search products, sales, customers…"
          label="Search everything"
          className="min-w-0 flex-1"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              closeSearch();
              input.current?.blur();
            } else keys.current?.onKeyDown(e);
          }}
          inputProps={{
            onFocus: () => !open && openSearch(),
            onClick: () => !open && openSearch(),
            role: "combobox",
            "aria-expanded": open,
            "aria-controls": LIST_ID,
            "aria-activedescendant": open && active ? active : undefined,
          }}
        />
        {open && (
          <>
            <button onClick={closeSearch} className="shrink-0 rounded-md p-2 text-sm text-muted-foreground hover:text-foreground sm:hidden">
              Cancel
            </button>
            <div className="absolute inset-x-0 top-full h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-card sm:left-0 sm:right-auto sm:mt-1 sm:h-auto sm:max-h-[min(36rem,75vh)] sm:w-[min(38rem,calc(100vw-20rem))] sm:min-w-full sm:rounded-xl sm:border sm:shadow-lg">
              <Results
                text={text}
                onDone={finish}
                onReceipt={(r) => {
                  finish();
                  setReceipt(r);
                }}
                keys={(k) => {
                  keys.current = k;
                }}
                onActive={setActive}
              />
            </div>
          </>
        )}
      </div>
      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} closeLabel="Close" />}
    </>
  );
}

interface Item {
  id: string;
  icon: LucideIcon;
  title: string;
  sub: string;
  right?: string;
  tone?: string;
  waiting?: boolean;
  run?: () => void;
  extra?: ReactNode;
}
interface Group {
  name: string;
  items: Item[];
  close?: boolean;
}

const uid = (user?: { id: string } | null) => user?.id ?? "";
const saved = <T,>(client: QueryClient, key: unknown[]) => client.getQueriesData<T>({ queryKey: key }).flatMap(([, d]) => (d ? [d] : []));
/** One of each, the first kept. */
const once = <T extends { id: string }>(list: T[]) => [...new Map([...list].reverse().map((x) => [x.id, x])).values()];
const newestFirst = <T extends { at: string }>(list: T[]) => list.sort((a, b) => b.at.localeCompare(a.at));

/** Sales, returns, payments and expenses this device knows about, sent or not. They are found with no connection too. */
function onThisDevice(client: QueryClient, userId: string, waiting: QueueItem[], sent: QueueItem[], customers: CustomerAccount[]) {
  const queued = [...waiting.map((i) => ({ ...i, unsent: true })), ...sent.map((i) => ({ ...i, unsent: false }))];
  const of = (type: QueueItem["type"]) => queued.filter((i) => i.type === type);

  const sales: FoundSale[] = of("sale").map(({ id, createdAt, payload: p, userName, unsent }) => {
    const lines = (p.items as FoundSale["lines"]) ?? [];
    return {
      id, reference: String(p.reference ?? ""), at: createdAt, method: String(p.method ?? ""), cashier: userName ?? "",
      customer: (p.customer as FoundSale["customer"]) ?? null, lines,
      subtotal: lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0), discount: Number(p.discount ?? 0), tax: Number(p.tax ?? 0),
      ...paidOf(p), waiting: unsent,
    };
  });
  for (const { sales: list } of saved<{ sales: DbSale[] }>(client, ["sales", userId])) {
    for (const s of list) {
      const known = s.customer ? customers.find((c) => c.name === s.customer) : undefined;
      sales.push({
        ...s, at: s.dateTime, cashier: s.cashier ?? "", paid: s.paid ?? s.total,
        customer: s.customer ? { id: known?.id, name: s.customer, phone: known?.phone } : null,
      });
    }
  }
  const me = useAuthStore.getState().user?.name ?? "";
  for (const { today } of saved<MySalesData>(client, ["finance", "mine", userId])) {
    for (const s of today) {
      if (!s.lines) continue; // saved by an older version, without what a receipt needs
      sales.push({
        ...s, lines: s.lines, cashier: me, customer: s.customer ?? null, paid: s.paid ?? s.total,
        subtotal: s.subtotal ?? s.total, discount: s.discount ?? 0, tax: s.tax ?? 0,
      });
    }
  }

  const returns: (ReturnRecord & { waiting?: boolean })[] = [
    ...of("return").map(({ id, createdAt, payload: p, userName, unsent }) => {
      const lines = (p.items as ReturnLine[]) ?? [];
      return {
        id, at: createdAt, reference: (p.reference as string) ?? null, customer: (p.customerName as string) ?? null,
        method: String(p.method ?? ""), recordedBy: userName ?? "", lines, waiting: unsent,
        refundTotal: lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0),
      };
    }),
    ...saved<ReturnRecord[]>(client, ["finance", "returns", userId]).flat(),
  ];

  const payments: FoundPayment[] = of("payment").filter((i) => i.payload.type === "CUSTOMER").map(({ id, createdAt, payload: p, unsent }) => ({
    id, at: createdAt, type: "CUSTOMER", partyId: String(p.customerId ?? "") || null,
    party: String(p.partyName ?? ""), reference: null, method: String(p.method ?? ""), amount: Number(p.amount ?? 0), waiting: unsent,
  }));
  type Paid = { id: string; date: string; amount: number; method: string | null; customerId: string };
  for (const p of (client.getQueryData(customerPaymentsQuery(userId).queryKey) as Paid[] | undefined) ?? []) {
    const who = customers.find((c) => c.id === p.customerId);
    if (who) payments.push({ id: p.id, at: p.date, type: "CUSTOMER", partyId: who.id, party: who.name, reference: null, method: p.method, amount: p.amount });
  }

  const expenses: FoundExpense[] = of("expense").map(({ id, createdAt, payload: p, unsent }) => ({
    id, at: createdAt, category: String(p.category ?? ""), description: String(p.description ?? p.category ?? ""),
    method: String(p.method ?? ""), amount: Number(p.amount ?? 0), waiting: unsent,
  }));
  for (const d of saved<FinanceData>(client, ["finance", userId])) {
    // Refunds and supplier payments are listed as what they are, not as expenses.
    for (const t of d.transactions ?? []) {
      if (t.type === "expense" && t.category !== "Refund" && t.category !== "Supplier payment") expenses.push(t);
    }
  }
  return { sales, returns, payments, expenses };
}

const day = (iso: string) => toInputValue(new Date(iso));

function Results({
  text,
  onDone,
  onReceipt,
  keys,
  onActive,
}: {
  text: string;
  onDone: () => void;
  onReceipt: (r: Receipt) => void;
  keys: (k: { onKeyDown: (e: React.KeyboardEvent) => void; active: string } | null) => void;
  onActive: (id: string) => void;
}) {
  const user = useAuthStore((s) => s.user);
  const role = user?.role as Role | undefined;
  const go = useGo();
  const client = useQueryClient();
  const connected = useConnected();
  const products = useProductsStore((s) => s.products);
  const customers = useCustomers().data;
  const suppliers = useSuppliersData().data;
  const documents = (client.getQueryData(documentsQuery(uid(user)).queryKey) as DocumentList | undefined)?.documents;
  const unsent = useUnsent(user?.id, 0);
  const [more, setMore] = useState<Set<string>>(new Set());
  useEffect(() => setMore(new Set()), [text]);

  // Records of any date come from the server; a pause in typing saves asking for every letter.
  const query = text.trim();
  const paused = usePaused(query);
  const tz = -new Date().getTimezoneOffset();
  const asking = connected && paused.length >= 2;
  const server = useQuery({
    queryKey: ["find", `for:${uid(user)}`, paused, tz],
    queryFn: () => getJson<SearchResults>(`/api/search?${new URLSearchParams({ q: paused, tz: String(tz) })}`),
    enabled: asking,
    staleTime: 10_000,
    gcTime: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const settled = asking && server.data && !server.isPlaceholderData && paused === query;
  const waiting = connected && query.length >= 2 && !settled && !server.isError;

  // Read again at each pause, not at each letter: a month of sales takes a moment to go through.
  const local = useMemo(
    () => onThisDevice(client, uid(user), unsent.queue, unsent.justSent.map((x) => x.item), customers ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, user?.id, unsent.queue, unsent.justSent, customers, paused]
  );

  const groups = useMemo<Group[]>(() => {
    if (!query) return [];
    const link = (href: string) => () => {
      onDone();
      go(href);
    };
    const list: Group[] = [];
    const add = (name: string, items: Item[], close = false) => items.length > 0 && list.push({ name, items, close });

    // What the server found, plus what this device has. While typing goes on, older answers are checked again here.
    const both = <T extends { id: string; at: string }>(theirs: T[] | undefined, ours: T[], get: (x: T) => Searchable) => {
      const known = settled ? theirs ?? [] : search(theirs ?? [], query, get, { near: false }).items;
      return newestFirst(once([...known, ...search(once(ours), query, get, { near: false }).items]));
    };
    const s = connected ? server.data : undefined;

    const pages = search(navItems.filter((n) => can(role, n.permission)), query, pageText, { rank: true, near: false }).items;
    const named = pages.filter((n) => query.length >= 3 && fold(n.label).startsWith(fold(query)));
    const pageItem = (n: NavItem): Item => ({ id: `page-${n.href}`, icon: n.icon, title: n.label, sub: "Open page", run: link(n.href) });
    add("Pages", named.map(pageItem));

    if (can(role, "inventory:view") || can(role, "pos:use")) {
      const found = search(products, query, productText, { rank: true });
      const sells = can(role, "pos:use");
      add(
        "Products",
        found.items.map((p) => ({
          id: `product-${p.id}`,
          icon: Boxes,
          title: p.name,
          sub: [p.brand, p.sku, p.category].filter(Boolean).join(" · "),
          right: `${p.sellingPrice > 0 ? formatCurrency(p.sellingPrice) : "No price"} · ${p.quantity > 0 ? `${formatNumber(p.quantity)} left` : "out"}`,
          tone: p.quantity <= 0 ? "text-destructive" : undefined,
          run: link(`${role === "CASHIER" ? "/pos" : "/inventory"}?q=${encodeURIComponent(p.sku)}`),
          extra: sells ? <AddToCart id={p.id} /> : undefined,
        })),
        found.close
      );
    }
    if (customers) {
      const found = search(customers, query, customerText, { rank: true });
      add(
        "Customers",
        found.items.map((c) => ({
          id: `customer-${c.id}`,
          icon: UserRound,
          title: c.name,
          sub: c.phone || c.email || "No phone number",
          right: c.creditBalance > 0 ? `owes ${formatCurrency(c.creditBalance)}` : "settled",
          tone: c.creditBalance > 0 ? "text-destructive" : undefined,
          waiting: c.waiting,
          run: link(`/customers?open=${encodeURIComponent(c.id)}`),
        })),
        found.close
      );
    }
    if (can(role, "pos:use") || can(role, "reports:view")) {
      add(
        "Sales",
        both<FoundSale>(s?.sales, local.sales, saleText).map((x) => ({
          id: `sale-${x.id}`,
          icon: ReceiptIcon,
          title: `${x.reference}${x.customer ? ` · ${x.customer.name}` : ""}`,
          sub: [formatPastTime(x.at), x.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")].filter(Boolean).join(" · "),
          right: formatCurrency(x.total),
          waiting: x.waiting,
          run: () => onReceipt(receiptOf(x, user?.businessName, customers, connected)),
        }))
      );
    }
    if (suppliers) {
      const found = search(suppliers.suppliers, query, supplierText, { rank: true });
      add(
        "Suppliers",
        found.items.map((x) => ({
          id: `supplier-${x.id}`,
          icon: Truck,
          title: x.name,
          sub: [x.contactName, x.phone, x.categories.join(", ")].filter(Boolean).join(" · "),
          right: x.outstanding > 0 ? `we owe ${formatCurrency(x.outstanding)}` : undefined,
          tone: x.outstanding > 0 ? "text-destructive" : undefined,
          run: link(`/suppliers?open=${encodeURIComponent(x.id)}`),
        })),
        found.close
      );
      const orders: OrderRow[] = suppliers.suppliers.flatMap((x) =>
        (suppliers.orders[x.id] ?? []).map((o) => ({ ...o, supplierId: x.id, supplierName: x.name }))
      );
      add(
        "Purchase orders",
        search(orders, query, orderText, { near: false }).items
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((o) => ({
            id: `order-${o.id}`,
            icon: ClipboardList,
            title: `${o.number} · ${o.supplierName}`,
            sub: `${o.status} · ${o.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}`,
            right: formatCurrency(o.total),
            waiting: o.waiting,
            run: link(`/suppliers?order=${encodeURIComponent(o.id)}`),
          }))
      );
    }
    if (can(role, "returns:use")) {
      add(
        "Returns",
        both<ReturnRecord & { waiting?: boolean }>(s?.returns, local.returns, returnText).map((r) => ({
          id: `return-${r.id}`,
          icon: Undo2,
          title: `${returnNumber(r.id)}${r.reference ? ` · ${r.reference}` : ""}${r.customer ? ` · ${r.customer}` : ""}`,
          sub: `${formatPastTime(r.at)} · ${r.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}`,
          right: `−${formatCurrency(r.refundTotal)}`,
          waiting: r.waiting,
          run: link(`/returns?day=${day(r.at)}&open=${encodeURIComponent(r.id)}`),
        }))
      );
    }
    const supplierPayments: FoundPayment[] = Object.entries(suppliers?.payments ?? {}).flatMap(([id, paid]) =>
      paid.map((p) => ({
        id: p.id, at: p.date, type: "SUPPLIER" as const, partyId: id, amount: p.amount, method: p.method, reference: p.orderNumber, waiting: p.waiting,
        party: suppliers!.suppliers.find((x) => x.id === id)?.name ?? "Supplier",
      }))
    );
    add(
      "Payments",
      both<FoundPayment>(
        s?.payments,
        [...local.payments, ...supplierPayments].filter((p) => can(role, p.type === "CUSTOMER" ? "customers:view" : "suppliers:view")),
        paymentText
      ).map((p) => ({
        id: `payment-${p.id}`,
        icon: Wallet,
        title: `${paymentNumber(p.id)} · ${p.party}`,
        sub: [formatPastTime(p.at), p.type === "CUSTOMER" ? "paid by customer" : "paid to supplier", p.method, p.reference].filter(Boolean).join(" · "),
        right: formatCurrency(p.amount),
        waiting: p.waiting,
        run: p.partyId ? link(`/${p.type === "CUSTOMER" ? "customers" : "suppliers"}?open=${encodeURIComponent(p.partyId)}`) : undefined,
      }))
    );
    if (can(role, "finance:view")) {
      add(
        "Expenses",
        both<FoundExpense>(s?.expenses, local.expenses, expenseText).map((e) => ({
          id: `expense-${e.id}`,
          icon: Wallet,
          title: e.description,
          sub: [formatPastTime(e.at), e.category, e.method].filter(Boolean).join(" · "),
          right: formatCurrency(e.amount),
          waiting: e.waiting,
          run: link(`/finance?day=${day(e.at)}&q=${encodeURIComponent(e.description)}`),
        }))
      );
    }
    if (documents && can(role, "documents:view")) {
      // Saved receipts are left out: the sale or payment they belong to is listed above.
      const mine = documents.filter((d) => !isSavedReceipt(d.id) && foldersFor(role).includes(d.category));
      add(
        "Documents",
        search(mine, query, documentText, { rank: true, near: false }).items.map((d) => ({
          id: `document-${d.id}`,
          icon: FileText,
          title: d.name,
          sub: `${d.category} · ${d.uploadedBy} · ${formatPastTime(d.createdAt)}`,
          run: link(`/documents?open=${encodeURIComponent(d.id)}`),
        }))
      );
    }
    if (can(role, "users:manage") && s) {
      const team: FoundUser[] = settled ? s.team : search(s.team, query, personText, { near: false }).items;
      add(
        "Team",
        team.map((u) => ({
          id: `user-${u.id}`,
          icon: Users,
          title: u.name,
          sub: `${u.email} · ${ROLE_LABELS[u.role]}${u.isActive ? "" : " · disabled"}`,
          run: link(`/settings?section=team&q=${encodeURIComponent(u.email)}`),
        }))
      );
    }
    add("Pages", pages.filter((n) => !named.includes(n)).map(pageItem));

    // Close spellings only when there is nothing better.
    const exact = list.filter((g) => !g.close);
    return exact.length > 0 ? exact : list;
    // `go` and `onDone` are made anew on every render and always do the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, products, customers, suppliers, documents, server.data, settled, connected, local, role]);

  const guessing = groups.length > 0 && groups.every((g) => g.close);
  // Wait for the server before saying that something is only a guess, or that there is nothing.
  const shown = guessing && waiting ? [] : groups;
  const rows = shown.flatMap((g, gi) => (more.has(`${gi}${g.name}`) ? g.items : g.items.slice(0, FEW)));
  const { active, setActive, onKeyDown } = useListKeys(rows.length, query, (i) => rows[i]?.run?.());
  const activeId = rows[active]?.id ?? "";
  useEffect(() => {
    keys({ onKeyDown, active: activeId });
    return () => keys(null);
  });
  useEffect(() => {
    onActive(activeId);
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, onActive]);

  if (!query) {
    return (
      <div className="space-y-3 p-4 text-sm">
        <p className="text-muted-foreground">
          Search the whole shop: a product or its code, a customer&apos;s name or phone, a receipt number, an amount like 48.41, or a date like 28 Dec.
        </p>
        <div className="flex flex-wrap gap-2">
          {navItems.filter((n) => can(role, n.permission)).map((n) => (
            <button
              key={n.href}
              onClick={() => {
                onDone();
                go(n.href);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <n.icon className="size-3.5 text-muted-foreground" /> {n.label}
            </button>
          ))}
        </div>
        <p className="hidden text-xs text-muted-foreground sm:block">Press / or Ctrl+K to come back here from any page.</p>
      </div>
    );
  }

  const terms = termsOf(query).map((t) => t.text);
  let at = -1;
  return (
    <div className="pb-2">
      <CloseNote show={guessing && !waiting} query={query} className="px-4 pt-3" />
      <div id={LIST_ID} role="listbox" aria-label="Search results">
        {shown.map((g, gi) => {
          const key = `${gi}${g.name}`;
          const items = more.has(key) ? g.items : g.items.slice(0, FEW);
          return (
            <div key={key} role="group" aria-label={g.name}>
              <p className="px-4 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.name}</p>
              {items.map((item) => {
                at += 1;
                const index = at;
                return (
                  <div
                    key={item.id}
                    id={item.id}
                    role="option"
                    aria-selected={index === active}
                    onMouseMove={() => index !== active && setActive(index)}
                    onClick={item.run}
                    className={cn("mx-2 flex items-center gap-3 rounded-lg px-2 py-2", item.run && "cursor-pointer", index === active && "bg-muted")}
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                      <item.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        <Marked text={item.title} terms={terms} />
                        {item.waiting && <Badge variant="warning" className="ml-2">Waiting to send</Badge>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground"><Marked text={item.sub} terms={terms} /></span>
                    </span>
                    {item.right && <span className={cn("shrink-0 text-right text-xs tabular-nums text-muted-foreground", item.tone)}>{item.right}</span>}
                    {item.extra}
                    {index === active && item.run && !item.extra && <CornerDownLeft className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" aria-hidden />}
                  </div>
                );
              })}
              {g.items.length > items.length && (
                <button
                  onClick={() => setMore((prev) => new Set(prev).add(key))}
                  className="mx-2 rounded-lg px-2 py-1.5 text-xs font-medium text-brand hover:bg-muted"
                >
                  Show {g.items.length - items.length} more
                </button>
              )}
            </div>
          );
        })}
      </div>
      {waiting ? (
        <p className="flex items-center gap-2 px-4 pt-3 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin" /> Searching older records…
        </p>
      ) : (
        shown.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground" role="status">
            {query.length < 2 ? "Type at least 2 letters or numbers." : `Nothing found for “${query}”.`}
          </p>
        )
      )}
      {query.length >= 2 && (!connected || server.isError) && (
        <p className="mx-4 mt-3 flex items-start gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <WifiOff className="mt-px size-3.5 shrink-0" />
          {connected
            ? "The server couldn't search older records just now. These are from this device."
            : "No connection: searching what is saved on this device. Older sales and payments can be found when it returns."}
        </p>
      )}
    </div>
  );
}

/** The words that were typed, picked out in a result. */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  const words = terms.filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.join("|")})`, "ig"));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-brand/15 text-inherit">{p}</mark> : p))}</>;
}

function AddToCart({ id }: { id: string }) {
  const [added, setAdded] = useState(false);
  const name = useProductsStore((s) => s.products.find((p) => p.id === id)?.name);
  return (
    <button
      type="button"
      aria-label={`Add ${name} to the cart`}
      title="Add to the cart"
      onClick={(e) => {
        e.stopPropagation();
        const p = useProductsStore.getState().products.find((x) => x.id === id);
        if (!p) return;
        useCartStore.getState().addItem({ productId: p.id, name: p.name, brand: p.brand, unitPrice: p.sellingPrice });
        setAdded(true);
        setTimeout(() => setAdded(false), 900);
      }}
      className={cn("shrink-0 rounded-md border border-border p-1.5 hover:border-brand hover:text-brand", added ? "border-brand text-brand" : "text-muted-foreground")}
    >
      {added ? <Check className="size-4" /> : <ShoppingCart className="size-4" />}
    </button>
  );
}

/** A found sale's receipt, printed again with what the customer owes today. */
function receiptOf(s: FoundSale, business: string | undefined, customers: CustomerAccount[] | undefined, connected: boolean): Receipt {
  const account = s.customer && customers?.find((c) => (s.customer!.id ? c.id === s.customer!.id : c.name === s.customer!.name));
  const owes = account?.balance ?? account?.creditBalance ?? 0;
  return {
    title: "Sales Receipt",
    number: s.reference,
    dateTime: new Date(s.at).toLocaleString("en-GB"),
    business: business ?? COMPANY_NAME,
    cashier: s.cashier,
    method: s.paid > 0 ? s.method ?? undefined : "On credit",
    customer: s.customer ?? undefined,
    sale: {
      lines: s.lines, subtotal: s.subtotal, discount: s.discount, tax: s.tax, total: s.total,
      received: s.paid, change: 0, onCredit: onCredit(s.total, s.paid),
    },
    balance: owes > 0 ? { outstanding: owes, asOf: `As ${connected ? "of" : "known on this device at"} ${new Date().toLocaleString("en-GB")}.` } : undefined,
  };
}

# Canada's Ventures ERP

The ERP for Canada's Ventures (Ketan BU Junction): inventory, point of sale, customers, suppliers, documents and finance. Built with Next.js 15 (App Router), TypeScript, Tailwind, Prisma, and Dexie.

This is a **runnable foundation**, not a finished product. The shell, navigation, auth flow, dashboard, inventory table, and POS all work out of the box on **sample data** so you can see and feel the app before connecting a database. From here you build each module against the real backend.

---

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000. You'll land on the login screen — click any **demo role** (Business Owner, Manager, Cashier, Accountant) to enter without a backend.

> `npm install` runs `prisma generate` automatically. It won't connect to a database, so it succeeds even before you set one up.

---

## What works right now (on sample data)

- **Login** — demo roles, plus a real JWT login path that activates once a database + users exist.
- **Dashboard** — KPI cards, sales/profit area chart, revenue-by-category donut, recent sales table.
- **Inventory** — searchable product table with low-stock / out-of-stock states.
- **POS** — product grid, live cart with quantity controls, discount, tax, and checkout by payment method.
- **Sync indicator** — live online/offline + pending-changes badge in the top bar.
- **Role-aware sidebar** — nav items filter by the signed-in role.

Customers, Suppliers, Finance, Reports, and Settings are **scaffolded placeholders** — routed and styled, listing what each should contain.

---

## Connecting the database

1. Create a PostgreSQL database (Neon, Supabase, Railway, or local).
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a strong `JWT_SECRET`.
3. Push the schema and seed a demo user:

```bash
npm run db:push     # create tables from prisma/schema.prisma
npm run db:seed     # creates Demo Shop + owner@demo.shop / demo1234
```

4. Real login now works at `/api/auth/login`. The login form already calls it and only falls back to the demo session if the backend isn't reachable.

Useful commands: `npm run db:studio` (browse data), `npm run db:migrate` (versioned migrations).

---

## Project structure

```
src/
├── app/
│   ├── (auth)/login/        # login screen
│   ├── (dashboard)/         # authenticated shell + module pages
│   │   ├── layout.tsx       # sidebar + topbar + auth guard
│   │   ├── dashboard/  inventory/  pos/
│   │   └── customers/ suppliers/ finance/ reports/ settings/
│   ├── api/                 # route handlers (health, auth/login)
│   ├── layout.tsx  globals.css  page.tsx
├── components/
│   ├── ui/                  # button, card, input, badge (shadcn-style)
│   ├── layout/              # sidebar, topbar, sync indicator, nav config
│   ├── dashboard/           # stat card + charts
│   └── auth/                # client auth guard
├── lib/
│   ├── prisma.ts  auth.ts  utils.ts  mock-data.ts
│   └── offline/             # Dexie db + sync engine
├── store/                   # zustand (auth, ui)
├── hooks/                   # use-online
└── types/
prisma/schema.prisma         # all ERP tables
```

---

## Important: read before going to production

This starter makes three things deliberately simple. Treat them as design decisions you still owe, not finished features:

1. **The offline sync engine is a stub.** `src/lib/offline/sync.ts` uses a naive queue-and-flush. For an ERP touching money and stock, **last-write-wins is dangerous** — two offline devices selling the same item will overwrite each other's counts. Before production, design a real conflict strategy (e.g. server-authoritative stock deltas rather than absolute values, per-entity merge rules, and a `/api/sync` endpoint that validates each operation).

2. **Auth is client-persisted for the demo.** The demo session lives in `localStorage`. The real path issues a JWT in an httpOnly cookie (see `api/auth/login`). For production, gate routes with middleware that verifies the cookie server-side, and stop trusting the client store as the source of truth.

3. **Financial statements need real accounting.** A correct Balance Sheet and Cash Flow Statement require **double-entry bookkeeping**, not summing transactions. Decide how deep you want to go before building the Finance module.

Other integration points that need third-party providers (and credentials): Mobile Money / card payments (e.g. Paystack, Hubtel, MTN MoMo), SMS and email receipts, and barcode hardware.

---

## Stack

Next.js 15 · React 19 · TypeScript · Tailwind CSS · Prisma · PostgreSQL · Dexie (IndexedDB) · TanStack Query · Zustand · Recharts · Lucide.

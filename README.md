# Canada's Ventures ERP

The ERP for Canada's Ventures (Ketan BU Junction): inventory, point of sale, customers, suppliers, documents and finance. Built with Next.js 15 (App Router), TypeScript, Tailwind and Prisma.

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

## Search

- **The box at the top of every page** searches the whole shop: products, customers, sales, suppliers, purchase orders, returns, payments, expenses, documents and team members. Press `/` or `Ctrl+K` to jump to it. Each person only gets what their role can open.
- **Every list has its own box** too, including Reports, Finance, Returns, purchase orders and Team. Exports follow what is listed.
- Type words in any order. Codes and phone numbers match with or without dashes and spaces, and +233 equals 0. Amounts (`48.41`) and dates (`28 Dec`, `today`) work. A misspelt name shows the closest spelling and says so.
- **Offline**, it searches what is saved on the device, including sales not sent yet. Older records are found again when the connection returns.
- **Barcodes:** open a product, click *Barcode* and scan the pack. After that, scanning at the Point of Sale adds it to the cart.

The matching rules are in `src/lib/search.ts` (device) and `src/lib/search-server.ts` (database).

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
│   ├── api/                 # route handlers (sync, products, auth, …)
│   ├── layout.tsx  globals.css  page.tsx
├── components/
│   ├── ui/                  # button, card, input, badge (shadcn-style)
│   ├── layout/              # sidebar, topbar, sync indicator, nav config
│   ├── dashboard/           # stat card + charts
│   └── auth/                # client auth guard
├── lib/
│   ├── prisma.ts  auth.ts  utils.ts  mock-data.ts
│   ├── sync.ts  sync-server.ts   # shared sync types; server-side rules
│   └── offline/             # queue of waiting changes + sync engine
├── store/                   # zustand (auth, ui)
├── hooks/                   # use-online
└── types/
prisma/schema.prisma         # all ERP tables
```

---

## Important: read before going to production

How the two riskiest parts work, and one thing still owed:

1. **Offline sync: the server owns the stock.** Devices never send a stock total. Each change ("sold 2", "counted 12, was 10") is saved on the device with its own id, then sent to `/api/sync`, which checks the user's permission and the data, and applies it **exactly once** together with a line in `InventoryMovement`. Only `moveStock` in `src/lib/stock-server.ts` changes stock. Rules (`src/lib/sync-server.ts`, `src/lib/orders-server.ts`):
   - Sales always count, because they already happened. Selling the same last item on two offline devices keeps both sales, takes stock below zero, and alerts everyone to count the shelf.
   - Stock counts travel as the difference, so sales made meanwhile still count.
   - Product edits merge field by field. If two people change the same field, the first to reach the server stays and the other is told.
   - Purchase orders can be placed, received and paid offline. The server gives an order its number when it arrives. If two people mark one delivery as received, its goods are added to stock once.
   - Payments from customers and to suppliers always count too, because the money changed hands. If two devices settled the same debt, both are kept and everyone is told about the extra.
   - Goods can be sold on credit from the cart, offline too. `Sale.customerId` says who bought them, and whatever the sale's `Payment` rows don't cover is on that customer's account; no balance is stored, so none can go out of step (`src/lib/accounts-server.ts`). A sale that isn't fully paid must have a customer. It counts as a sale on the day, and as money received only when it is paid.
   - A customer added at a till who has the same name, and the same phone or none, as an existing one is treated as the same person. A different phone makes a separate customer.
   - The receipt of every sale and customer payment is saved as a PDF in Documents, under Receipts, when it reaches the server (`src/lib/receipts-server.ts`, drawn by `src/lib/receipt-pdf.ts`). It shows what the customer owed at that moment. Opening Documents makes any that are missing, such as those of older sales. Their ids start with `receipt-`, and they can't be renamed or deleted.
   - A change is sent by the person who made it, or by an owner or manager who signs in on that device, so a cashier who has gone home doesn't hold up their sales. It is always recorded under the name, and with the permissions, of whoever made it.
   - These still need the server: signing in, adding or editing customers and suppliers on their own pages (a new customer can be added from the cart), cancelling an order the server already has, uploading or opening documents, and Settings.

   The app itself also opens with no connection. `public/sw.js` saves its pages, scripts and fonts on each device (never `/api`), and `src/lib/offline/saved-queries.ts` keeps the last figures of every page for the signed-in user until they sign out. This needs a real build (`npm run build`, then `npm start`) and an `https://` address or `localhost`; it is switched off under `npm run dev`. The bottom of the sidebar says when a device is ready. "Offline" means the server doesn't answer: with the server on the same computer or the shop's own network, everything keeps working without internet.

2. **Login: the server decides, on every request.** The login is a signed httpOnly cookie that lasts 7 days and is renewed while the app is used. `src/middleware.ts` verifies it before sending any page, and every API route except login, logout and `/api/health` reads the user's current record (active, role, session version) through `requireAny` / `requireUser`. New API routes must call one of these. `localStorage` only holds a name and role for display. `JWT_SECRET` (32+ characters) is required; there is no default. After 8 wrong passwords in a row for one email, only one try a minute is allowed (`src/lib/login-limit.ts`; kept in memory, so it is per server process). Cashiers can open only the Receipts and Technical Manuals folders in Documents; the server applies this to the list, the files and the notifications (`folderLimit` in `src/lib/documents.ts`).

3. **Financial statements need real accounting.** A correct Balance Sheet and Cash Flow Statement require **double-entry bookkeeping**, not summing transactions. Decide how deep you want to go before building the Finance module.

Other integration points that need third-party providers (and credentials): Mobile Money / card payments (e.g. Paystack, Hubtel, MTN MoMo), SMS and email receipts, and barcode hardware.

---

## Stack

Next.js 15 · React 19 · TypeScript · Tailwind CSS · Prisma · PostgreSQL · TanStack Query · Zustand · Recharts · Lucide.

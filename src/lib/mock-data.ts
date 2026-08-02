import type { Product } from "@/types";
import catalogue from "./catalogue.json";

// Sample data so the UI is alive before a database is connected.
// Once Postgres is wired up, replace these reads with React Query + API calls.

export const stats = {
  salesToday: 4820.5,
  weeklySales: 28940.0,
  monthlySales: 118200.0,
  totalRevenue: 642300.0,
  totalExpenses: 411800.0,
  netProfit: 230500.0,
  inventoryValue: 187400.0,
  stockAlerts: 7,
  pendingOrders: 12,
};

export const salesTrend = [
  { day: "Mon", sales: 3200, profit: 1180 },
  { day: "Tue", sales: 4100, profit: 1520 },
  { day: "Wed", sales: 3850, profit: 1390 },
  { day: "Thu", sales: 5200, profit: 2010 },
  { day: "Fri", sales: 6100, profit: 2480 },
  { day: "Sat", sales: 7300, profit: 3050 },
  { day: "Sun", sales: 4820, profit: 1820 },
];

export const categoryBreakdown = [
  { name: "Beverages", value: 38200 },
  { name: "Groceries", value: 51400 },
  { name: "Personal Care", value: 22600 },
  { name: "Household", value: 18900 },
  { name: "Stationery", value: 9300 },
];

// Products come from the imported Excel catalogue (scripts/build-catalogue.mjs).
// The source files have no price or stock, so those are left unset (0) and the
// UI marks them accordingly until a user fills them in.
export interface CatalogueItem {
  code: string;
  name: string;
  department: string | null;
  category: string;
  subCategory: string | null;
  brand: string | null;
  specifications: string | null;
  unitSize: string | null;
  unitOfMeasure: string | null;
  packaging: string | null;
  source: string;
}

// Deterministic pseudo-random from the product code, so dummy prices and stock
// stay stable across reloads (and match anywhere `products` is read).
function seededFrom(code: string) {
  let h = 2166136261;
  for (let i = 0; i < code.length; i++) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const a = (h >>> 0) % 1000;
  const b = ((h >>> 8) >>> 0) % 1000;
  return { a, b };
}

// DEMO ONLY: the source files have no price or stock, so we synthesise plausible
// values. Replace with real data (or edit per product) before going live.
function dummyPricing(code: string) {
  const { a, b } = seededFrom(code);
  const cost = 15 + (a % 486); // ₵15–₵500
  const margin = 1.2 + (b % 45) / 100; // 20%–65% markup
  const sellingPrice = Math.round(cost * margin * 2) / 2; // nearest ₵0.50
  const quantity = b % 90; // 0–89, gives in/low/out variety
  return { costPrice: cost, sellingPrice, quantity, reorderLevel: 12 };
}

export const products: Product[] = (catalogue as CatalogueItem[]).map((c) => ({
  id: c.code,
  name: c.name,
  sku: c.code,
  category: c.category,
  ...dummyPricing(c.code),
  brand: c.brand,
  subCategory: c.subCategory,
  specifications: c.specifications,
  unitOfMeasure: c.unitOfMeasure ?? c.unitSize,
  packaging: c.packaging,
  department: c.department,
  source: c.source,
  priced: true,
  stockKnown: true,
}));

export const productCategories = Array.from(new Set(products.map((p) => p.category))).sort();

export const recentSales = [
  { ref: "INV-2041", customer: "Walk-in", total: 86.5, method: "Mobile Money", time: "2 min ago" },
  { ref: "INV-2040", customer: "Ama Mensah", total: 212.0, method: "Cash", time: "18 min ago" },
  { ref: "INV-2039", customer: "Walk-in", total: 45.0, method: "Card", time: "37 min ago" },
  { ref: "INV-2038", customer: "Kojo Antwi", total: 540.0, method: "Split", time: "1 hr ago" },
  { ref: "INV-2037", customer: "Walk-in", total: 19.5, method: "Cash", time: "1 hr ago" },
];

// --- Reports ---------------------------------------------------------------

export const salesByDay = [
  { date: "2024-06-03", orders: 64, gross: 3520, discount: 320, net: 3200 },
  { date: "2024-06-04", orders: 78, gross: 4480, discount: 380, net: 4100 },
  { date: "2024-06-05", orders: 71, gross: 4190, discount: 340, net: 3850 },
  { date: "2024-06-06", orders: 92, gross: 5640, discount: 440, net: 5200 },
  { date: "2024-06-07", orders: 108, gross: 6610, discount: 510, net: 6100 },
  { date: "2024-06-08", orders: 126, gross: 7910, discount: 610, net: 7300 },
  { date: "2024-06-09", orders: 84, gross: 5220, discount: 400, net: 4820 },
];

export const salesByMonth = [
  { month: "Jan", net: 92400, tax: 2772 },
  { month: "Feb", net: 88100, tax: 2643 },
  { month: "Mar", net: 105300, tax: 3159 },
  { month: "Apr", net: 99800, tax: 2994 },
  { month: "May", net: 112600, tax: 3378 },
  { month: "Jun", net: 118200, tax: 3546 },
];

export const expenseBreakdown = [
  { category: "Restocking / purchases", amount: 286400 },
  { category: "Rent & utilities", amount: 54000 },
  { category: "Salaries & wages", amount: 42800 },
  { category: "Transport & logistics", amount: 16900 },
  { category: "Marketing", amount: 7300 },
  { category: "Miscellaneous", amount: 4400 },
];

// --- Settings / team -------------------------------------------------------

export const teamMembers = [
  { id: "u1", name: "Demo Owner", email: "owner@demo.shop", role: "BUSINESS_OWNER", status: "active", lastActive: "Just now" },
  { id: "u2", name: "Akosua Boateng", email: "akosua@demo.shop", role: "MANAGER", status: "active", lastActive: "2 hours ago" },
  { id: "u3", name: "Yaw Owusu", email: "yaw@demo.shop", role: "CASHIER", status: "active", lastActive: "Yesterday" },
  { id: "u4", name: "Efua Sarpong", email: "efua@demo.shop", role: "ACCOUNTANT", status: "active", lastActive: "3 days ago" },
  { id: "u5", name: "Kwame Asante", email: "kwame@demo.shop", role: "CASHIER", status: "invited", lastActive: "—" },
];

export const businessProfileDefaults = {
  name: "Demo Shop",
  phone: "+233 24 000 0000",
  email: "hello@demo.shop",
  address: "12 Adum High St, Kumasi, Ghana",
  taxId: "GHA-123456789",
  currency: "GHS",
};

// --- Finance ---------------------------------------------------------------

export const financialMonthly = [
  { month: "Jan", revenue: 92400, expenses: 71200, net: 21200 },
  { month: "Feb", revenue: 88100, expenses: 69800, net: 18300 },
  { month: "Mar", revenue: 105300, expenses: 78400, net: 26900 },
  { month: "Apr", revenue: 99800, expenses: 75600, net: 24200 },
  { month: "May", revenue: 112600, expenses: 82100, net: 30500 },
  { month: "Jun", revenue: 118200, expenses: 84300, net: 33900 },
];

export interface LedgerEntry {
  id: string;
  date: string;
  type: "income" | "expense";
  category: string;
  description: string;
  method: string;
  amount: number;
}

export const ledger: LedgerEntry[] = [
  { id: "t1", date: "2024-06-09", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 4820 },
  { id: "t2", date: "2024-06-09", type: "expense", category: "Restocking", description: "Beverages restock — Voltic", method: "Mobile Money", amount: 1850 },
  { id: "t3", date: "2024-06-08", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 7300 },
  { id: "t4", date: "2024-06-08", type: "expense", category: "Transport", description: "Delivery van fuel", method: "Cash", amount: 320 },
  { id: "t5", date: "2024-06-07", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 6100 },
  { id: "t6", date: "2024-06-07", type: "expense", category: "Salaries", description: "Weekly wages — 3 staff", method: "Bank transfer", amount: 1775 },
  { id: "t7", date: "2024-06-06", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 5200 },
  { id: "t8", date: "2024-06-05", type: "expense", category: "Rent & utilities", description: "June electricity (ECG)", method: "Mobile Money", amount: 640 },
  { id: "t9", date: "2024-06-05", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 3850 },
  { id: "t10", date: "2024-06-04", type: "expense", category: "Restocking", description: "Groceries restock — Indomie, Peak", method: "Bank transfer", amount: 3200 },
  { id: "t11", date: "2024-06-04", type: "income", category: "Sales", description: "Daily POS takings", method: "Mixed", amount: 4100 },
  { id: "t12", date: "2024-06-03", type: "expense", category: "Marketing", description: "Local radio advert", method: "Mobile Money", amount: 450 },
];

// Structured monthly Profit & Loss (current month). Subtotals are derived in the
// page so the numbers always reconcile.
export const monthlyPnl = {
  period: "June 2024",
  grossSales: 121800,
  discounts: 3600, // -> net revenue 118,200 (matches salesByMonth June)
  cogs: 70900,
  operatingExpenses: [
    { category: "Rent & utilities", amount: 9000 },
    { category: "Salaries & wages", amount: 7100 },
    { category: "Transport & logistics", amount: 2800 },
    { category: "Marketing", amount: 1200 },
    { category: "Miscellaneous", amount: 700 },
  ],
  tax: 3546, // matches salesByMonth June tax
};

// --- Customers -------------------------------------------------------------

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  totalSpent: number;
  orders: number;
  creditBalance: number; // amount the customer currently owes the shop
  lastPurchase: string;
}

export const customers: Customer[] = [
  { id: "c1", name: "Ama Mensah", phone: "+233 24 111 2233", email: "ama.mensah@gmail.com", totalSpent: 4820, orders: 38, creditBalance: 480, lastPurchase: "2024-06-09" },
  { id: "c2", name: "Kojo Antwi", phone: "+233 20 998 7766", email: "kojo.antwi@gmail.com", totalSpent: 2140, orders: 17, creditBalance: 320, lastPurchase: "2024-06-08" },
  { id: "c3", name: "Kwabena Osei", phone: "+233 27 555 4321", email: "k.osei@outlook.com", totalSpent: 8650, orders: 54, creditBalance: 1250, lastPurchase: "2024-06-09" },
  { id: "c4", name: "Efua Sarpong", phone: "+233 55 222 1190", email: "efua.s@gmail.com", totalSpent: 180, orders: 2, creditBalance: 0, lastPurchase: "2024-06-05" },
  { id: "c5", name: "Adwoa Boateng", phone: "+233 24 770 6655", email: "adwoa.b@gmail.com", totalSpent: 1560, orders: 21, creditBalance: 90, lastPurchase: "2024-06-07" },
  { id: "c6", name: "Yaw Darko", phone: "+233 26 334 8821", email: "yaw.darko@gmail.com", totalSpent: 940, orders: 9, creditBalance: 150, lastPurchase: "2024-06-06" },
];

export const customerPurchases: Record<string, { ref: string; date: string; items: number; total: number; method: string }[]> = {
  c1: [
    { ref: "INV-2041", date: "2024-06-09", items: 6, total: 86.5, method: "Mobile Money" },
    { ref: "INV-2009", date: "2024-06-04", items: 3, total: 142.0, method: "Cash" },
    { ref: "INV-1980", date: "2024-05-29", items: 9, total: 210.5, method: "Card" },
  ],
  c2: [
    { ref: "INV-2040", date: "2024-06-08", items: 4, total: 212.0, method: "Cash" },
    { ref: "INV-1995", date: "2024-06-01", items: 2, total: 64.0, method: "Mobile Money" },
  ],
  c3: [
    { ref: "INV-2038", date: "2024-06-09", items: 12, total: 540.0, method: "Split" },
    { ref: "INV-2012", date: "2024-06-05", items: 8, total: 388.0, method: "Card" },
    { ref: "INV-1975", date: "2024-05-28", items: 15, total: 612.0, method: "Cash" },
  ],
  c4: [{ ref: "INV-2015", date: "2024-06-05", items: 2, total: 90.0, method: "Cash" }],
  c5: [
    { ref: "INV-2031", date: "2024-06-07", items: 5, total: 74.0, method: "Mobile Money" },
    { ref: "INV-1999", date: "2024-06-02", items: 3, total: 48.5, method: "Cash" },
  ],
  c6: [{ ref: "INV-2022", date: "2024-06-06", items: 4, total: 96.0, method: "Mobile Money" }],
};

// --- Suppliers -------------------------------------------------------------

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  categories: string[];
  outstanding: number; // amount the shop still owes this supplier
  lastOrder: string;
  rating: number; // out of 5
  onTimePct: number;
}

export const suppliers: Supplier[] = [
  { id: "s1", name: "AutoParts Ghana Ltd", contactName: "Nii Armah", phone: "+233 30 222 1100", email: "sales@autopartsgh.com", address: "Spintex Rd, Accra", categories: ["Brake System", "Filters"], outstanding: 1850, lastOrder: "2024-06-09", rating: 4.6, onTimePct: 94 },
  { id: "s2", name: "Kumasi Spare Parts Co", contactName: "Abena Owusu", phone: "+233 32 204 5566", email: "orders@kumasispares.com", address: "Adum, Kumasi", categories: ["Suspension Parts", "Engine Parts"], outstanding: 3200, lastOrder: "2024-06-04", rating: 4.2, onTimePct: 88 },
  { id: "s3", name: "Lube & Chemicals Depot", contactName: "Samuel Tetteh", phone: "+233 24 889 2210", email: "info@lubedepot.gh", address: "Tema Industrial Area", categories: ["Lubricants", "Service Chemicals"], outstanding: 0, lastOrder: "2024-05-30", rating: 4.8, onTimePct: 97 },
  { id: "s4", name: "ToolMart Supplies", contactName: "Grace Adjei", phone: "+233 27 661 4432", email: "grace@toolmart.gh", address: "Ring Rd, Accra", categories: ["Hand Tools", "Workshop Tools"], outstanding: 0, lastOrder: "2024-05-26", rating: 4.0, onTimePct: 82 },
  { id: "s5", name: "PowerCell Batteries", contactName: "Kofi Asare", phone: "+233 30 277 8800", email: "trade@powercell.gh", address: "Accra", categories: ["Auto Electrical"], outstanding: 640, lastOrder: "2024-06-07", rating: 4.5, onTimePct: 91 },
];

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  date: string;
  items: number;
  total: number;
  status: "Draft" | "Sent" | "Received" | "Paid";
}

export const purchaseOrders: PurchaseOrder[] = [
  { id: "PO-1043", supplierId: "s1", supplierName: "Accra Beverages Ltd", date: "2024-06-09", items: 8, total: 1850, status: "Received" },
  { id: "PO-1042", supplierId: "s2", supplierName: "Kumasi Wholesale Co", date: "2024-06-04", items: 14, total: 3200, status: "Received" },
  { id: "PO-1041", supplierId: "s5", supplierName: "Voltic Ghana", date: "2024-06-07", items: 5, total: 640, status: "Sent" },
  { id: "PO-1040", supplierId: "s3", supplierName: "CleanHome Distributors", date: "2024-05-30", items: 10, total: 1420, status: "Paid" },
  { id: "PO-1039", supplierId: "s4", supplierName: "PaperPlus Stationery", date: "2024-05-26", items: 6, total: 780, status: "Paid" },
  { id: "PO-1038", supplierId: "s1", supplierName: "Accra Beverages Ltd", date: "2024-05-22", items: 9, total: 1620, status: "Paid" },
];
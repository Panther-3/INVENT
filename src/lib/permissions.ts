import type { Role } from "@/types";

// Every capability in the app. "<module>:view" opens a page; "<module>:manage"
// (or :use) allows the actions inside it.
export type Permission =
  | "dashboard:view"
  | "inventory:view" | "inventory:manage"
  | "pos:use"
  | "returns:use"
  | "customers:view" | "customers:manage"
  | "suppliers:view" | "suppliers:manage"
  | "finance:view" | "finance:manage"
  | "reports:view"
  | "documents:view" | "documents:manage"
  | "settings:view" | "users:manage" | "business:manage";

const ALL: Permission[] = [
  "dashboard:view",
  "inventory:view", "inventory:manage",
  "pos:use", "returns:use",
  "customers:view", "customers:manage",
  "suppliers:view", "suppliers:manage",
  "finance:view", "finance:manage",
  "reports:view",
  "documents:view", "documents:manage",
  "settings:view", "users:manage", "business:manage",
];

// The single source of truth for who can do what.
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: ALL,
  BUSINESS_OWNER: ALL,
  MANAGER: [
    "dashboard:view",
    "inventory:view", "inventory:manage",
    "pos:use", "returns:use",
    "customers:view", "customers:manage",
    "suppliers:view", "suppliers:manage",
    "finance:view",
    "reports:view",
    "documents:view", "documents:manage",
  ],
  ACCOUNTANT: [
    "dashboard:view",
    "inventory:view",
    "customers:view",
    "suppliers:view",
    "finance:view", "finance:manage",
    "reports:view",
    "documents:view",
  ],
  CASHIER: [
    "dashboard:view",
    "inventory:view",
    "pos:use", "returns:use",
    "customers:view",
    "documents:view",
  ],
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

// Which permission a route requires to be opened (longest prefix wins).
export const ROUTE_PERMISSIONS: { prefix: string; permission: Permission }[] = [
  { prefix: "/dashboard", permission: "dashboard:view" },
  { prefix: "/inventory", permission: "inventory:view" },
  { prefix: "/pos", permission: "pos:use" },
  { prefix: "/returns", permission: "returns:use" },
  { prefix: "/customers", permission: "customers:view" },
  { prefix: "/suppliers", permission: "suppliers:view" },
  { prefix: "/finance", permission: "finance:view" },
  { prefix: "/reports", permission: "reports:view" },
  { prefix: "/documents", permission: "documents:view" },
  { prefix: "/settings", permission: "settings:view" },
];

export function permissionForPath(path: string): Permission | null {
  const match = ROUTE_PERMISSIONS
    .filter((r) => path === r.prefix || path.startsWith(r.prefix + "/"))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return match?.permission ?? null;
}

/** True if the role may open this path. Unmapped paths are allowed once signed in. */
export function canAccessPath(role: Role | null | undefined, path: string): boolean {
  const perm = permissionForPath(path);
  return perm ? can(role, perm) : true;
}

// ---- Display metadata for the Settings "Roles & permissions" matrix --------
export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Admin",
  BUSINESS_OWNER: "Owner",
  MANAGER: "Manager",
  ACCOUNTANT: "Accountant",
  CASHIER: "Cashier",
};

export const PERMISSION_LABELS: { permission: Permission; label: string; group: string }[] = [
  { group: "Dashboard", permission: "dashboard:view", label: "View dashboard" },
  { group: "Inventory", permission: "inventory:view", label: "View inventory" },
  { group: "Inventory", permission: "inventory:manage", label: "Add / edit / delete products" },
  { group: "Point of Sale", permission: "pos:use", label: "Use POS & cart" },
  { group: "Returns", permission: "returns:use", label: "Process returns" },
  { group: "Customers", permission: "customers:view", label: "View customers" },
  { group: "Customers", permission: "customers:manage", label: "Manage customers & credit" },
  { group: "Suppliers", permission: "suppliers:view", label: "View suppliers" },
  { group: "Suppliers", permission: "suppliers:manage", label: "Manage suppliers & orders" },
  { group: "Finance", permission: "finance:view", label: "View finance" },
  { group: "Finance", permission: "finance:manage", label: "Record expenses & income" },
  { group: "Reports", permission: "reports:view", label: "View reports" },
  { group: "Documents", permission: "documents:view", label: "View & download documents" },
  { group: "Documents", permission: "documents:manage", label: "Upload / delete documents" },
  { group: "Settings", permission: "settings:view", label: "Open settings" },
  { group: "Settings", permission: "users:manage", label: "Manage users" },
  { group: "Settings", permission: "business:manage", label: "Edit business profile" },
];

export const ALL_ROLES: Role[] = ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER", "ACCOUNTANT", "CASHIER"];
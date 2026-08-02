import type { Role } from "@/types";

// The POS "salesperson" is the CASHIER role in this system. The cart is visible
// and usable only to salespeople. Change this list to add a dedicated
// SALESPERSON role (also add it to the Prisma `Role` enum and nav-config).
export const SALESPERSON_ROLES: Role[] = ["CASHIER"];

// Who may upload / delete company documents. Everyone else can still view.
export const DOCUMENT_MANAGER_ROLES: Role[] = ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER"];

export const isSalesperson = (role?: Role | null): boolean =>
  !!role && SALESPERSON_ROLES.includes(role);

export const canManageDocuments = (role?: Role | null): boolean =>
  !!role && DOCUMENT_MANAGER_ROLES.includes(role);

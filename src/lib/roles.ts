import type { Role } from "@/types";
import { can } from "@/lib/permissions";

// Who may upload / delete company documents. Everyone else can still view.
export const DOCUMENT_MANAGER_ROLES: Role[] = ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER"];

/** Who has the cart and can sell: every role with "Use POS & cart" in permissions.ts, the same rule the server applies. */
export const isSalesperson = (role?: Role | null): boolean => can(role, "pos:use");

export const canManageDocuments = (role?: Role | null): boolean =>
  !!role && DOCUMENT_MANAGER_ROLES.includes(role);

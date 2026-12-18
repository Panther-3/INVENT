import { cookies } from "next/headers";
import { verifyToken, type TokenPayload } from "@/lib/auth";

/** Resolve the signed-in user from the httpOnly bf_token cookie, or null. */
export async function getAuth(): Promise<TokenPayload | null> {
  const token = (await cookies()).get("bf_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

/** Roles allowed to create/edit/delete users and edit the business profile. */
export function canManageUsers(role?: string): boolean {
  return role === "SUPER_ADMIN" || role === "BUSINESS_OWNER";
}
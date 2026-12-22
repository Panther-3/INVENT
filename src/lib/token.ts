import jwt, { type SignOptions } from "jsonwebtoken";

// Signing and checking the login token. Used by the API routes and by the
// middleware, so nothing here may touch the database.

export const AUTH_COOKIE = "bf_token";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

export type TokenPayload = {
  sub: string; // user id
  businessId: string;
  role: string;
  name: string;
  sv?: number; // the user's sessionVersion when the token was made
};

export class MissingSecretError extends Error {
  constructor() {
    super("JWT_SECRET in the .env file is missing or shorter than 32 characters. Set it and restart the app.");
  }
}

// There is no built-in fallback: with a secret that's in the source code, anyone
// could write their own owner login.
function secret(): string {
  const s = process.env.JWT_SECRET ?? "";
  if (s.length < 32) throw new MissingSecretError();
  return s;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, secret(), { algorithm: "HS256", expiresIn: SESSION_SECONDS } as SignOptions);
}

/** The token's contents if we signed it and it hasn't expired, otherwise null. */
export function verifyToken(token: string | undefined): (TokenPayload & { iat: number; exp: number }) | null {
  if (!token) return null;
  const key = secret();
  try {
    const p = jwt.verify(token, key, { algorithms: ["HS256"] });
    if (typeof p === "string" || !p.sub || !p.businessId || !p.role) return null;
    return p as TokenPayload & { iat: number; exp: number };
  } catch {
    return null;
  }
}

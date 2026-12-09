import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { isAllowedEmail, isDevAuthBypass } from "@/lib/auth/allowlist";

export interface AuthorizedUser {
  email: string;
  name: string;
  image?: string | null;
}

const DEMO_USER: AuthorizedUser = {
  email: "s.funakoshi2012@gmail.com",
  name: "Sena Developer",
  image: null,
};

/**
 * The single server-side identity check used by pages AND every API route.
 * Never trust middleware alone.
 */
export async function getAuthorizedUser(): Promise<AuthorizedUser | null> {
  if (isDevAuthBypass()) return DEMO_USER;

  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  if (!isAllowedEmail(email)) return null;

  return {
    email: email.toLowerCase(),
    name: session.user?.name || email.split("@")[0],
    image: session.user?.image ?? null,
  };
}

export function isMutatingRequest(request: Request): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase());
}

/** Reject cross-site mutations (cookies are SameSite=Lax, this is belt & braces). */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function requestMeta(request: Request): { ip: string | null; userAgent: string | null } {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null;
  return { ip, userAgent: request.headers.get("user-agent") };
}

export type ApiAuthResult =
  | { ok: true; user: AuthorizedUser; meta: { ip: string | null; userAgent: string | null } }
  | { ok: false; response: NextResponse };

export async function requireApiUser(
  request: Request,
  options: { allowCrossOrigin?: boolean } = {},
): Promise<ApiAuthResult> {
  const user = await getAuthorizedUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "unauthorized" },
        { status: 401, headers: { "cache-control": "no-store" } },
      ),
    };
  }
  if (!options.allowCrossOrigin && isMutatingRequest(request) && !isSameOrigin(request)) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "invalid_origin" }, { status: 403 }),
    };
  }
  return { ok: true, user, meta: requestMeta(request) };
}

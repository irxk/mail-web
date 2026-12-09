import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/config";
import { isAllowedEmail, isAuthConfigured, isDevAuthBypass } from "@/lib/auth/allowlist";

const PUBLIC_PREFIXES = [
  "/login",
  "/denied",
  "/api/auth",
  "/api/webhooks",
  "/api/cron",
  "/api/health",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const authMiddleware = auth((request) => {
  const { pathname, search } = request.nextUrl;

  if (isPublic(pathname)) {
    // Signed-in owners don't need the marketing/login page.
    if (pathname === "/login" && request.auth?.user?.email && isAllowedEmail(request.auth.user.email)) {
      return NextResponse.redirect(new URL("/mail/inbox", request.url));
    }
    return NextResponse.next();
  }

  if (isDevAuthBypass()) return NextResponse.next();

  const email = request.auth?.user?.email;
  if (!email) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
    }
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  if (!isAllowedEmail(email)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/denied", request.url));
  }

  return NextResponse.next();
});

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  // A local demo has no OAuth credentials; the server-side guard handles it.
  if (isDevAuthBypass()) return NextResponse.next();

  // Never invoke Auth.js without a secret: it throws MissingSecret on every
  // request. Public routes (login, health, webhooks, cron) stay available and
  // everything else is bounced to /login, which explains the missing config.
  if (!isAuthConfigured()) {
    const { pathname } = request.nextUrl;
    if (isPublic(pathname)) return NextResponse.next();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "auth_not_configured" }, { status: 500 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // The Auth.js wrapper is typed for route handlers, but its runtime signature
  // is the standard middleware `(request, event)` pair.
  const runAuth = authMiddleware as unknown as (
    request: NextRequest,
    event: NextFetchEvent,
  ) => ReturnType<typeof NextResponse.next>;
  return runAuth(request, event);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};

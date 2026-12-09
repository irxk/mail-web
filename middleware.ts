import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { isAllowedEmail, isDevAuthBypass } from "@/lib/auth/allowlist";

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

export default auth((request) => {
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};

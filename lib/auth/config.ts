import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedEmail, FALLBACK_ALLOWED_EMAIL } from "@/lib/auth/allowlist";

const authSecret = process.env.AUTH_SECRET?.trim() || undefined;

/**
 * Auth.js (NextAuth v5).
 *
 * Access is deliberately narrow:
 *   1. Google proves the identity.
 *   2. The signIn callback rejects anything outside ALLOWED_GOOGLE_EMAILS.
 *   3. Every route handler re-validates the session (defence in depth).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      authorization: {
        params: {
          prompt: "select_account",
          access_type: "online",
        },
      },
    }),
  ],
  secret:
    authSecret ??
    (process.env.NODE_ENV !== "production" ? "sena-mail-local-dev-secret" : undefined),
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 30,
  },
  pages: {
    signIn: "/login",
    error: "/denied",
  },
  events: {
    // Audit once, at actual sign-in, instead of querying on every navigation.
    async signIn({ user }) {
      if (!user.email) return;
      const actor = user.email;
      void import("@/lib/audit")
        .then((mod) =>
          mod.recordAudit({
            type: "auth.login",
            actor,
            ip: null,
            userAgent: "next-auth",
            detail: { provider: "google" },
          }),
        )
        .catch(() => undefined);
    },
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!user.email) return false;
      if (
        account?.provider === "google" &&
        profile &&
        (profile as { email_verified?: boolean }).email_verified === false
      ) {
        return false;
      }
      const allowed = isAllowedEmail(user.email);
      if (!allowed) {
        // Best-effort audit. Never block the deny path on logging failure.
        void import("@/lib/audit")
          .then((mod) =>
            mod.recordAudit({
              type: "auth.denied",
              actor: user.email ?? "unknown",
              detail: { reason: "not_in_allowlist" },
            }),
          )
          .catch(() => undefined);
      }
      return allowed;
    },
    async jwt({ token, user }) {
      if (user?.email) token.email = user.email;
      if (user?.name) token.name = user.name;
      if (user?.image) token.picture = user.image;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.email = String(token.email ?? session.user.email ?? "");
        session.user.name = String(token.name ?? session.user.name ?? "");
        if (token.picture) session.user.image = String(token.picture);
      }
      return session;
    },
  },
});

export const DEV_USER_EMAIL = FALLBACK_ALLOWED_EMAIL;

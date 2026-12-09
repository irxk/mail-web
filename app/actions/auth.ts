"use server";

import { signIn, signOut } from "@/lib/auth/config";

export async function signInWithGoogle() {
  await signIn("google", { redirectTo: "/mail/inbox" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

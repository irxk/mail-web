"use client";

import { motion } from "framer-motion";
import { Lock, Mail } from "lucide-react";
import { signInWithGoogle } from "@/app/actions/auth";

export function LoginPanel() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="w-full max-w-[380px]"
    >
      <div className="mb-10 flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 items-center justify-center rounded-[5px] border border-ink text-[13px] font-semibold"
        >
          S
        </span>
        <div>
          <p className="text-[15px] font-semibold tracking-tight">Sena Mail</p>
          <p className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">senaf.me</p>
        </div>
      </div>

      <h1 className="text-[30px] font-medium leading-[1.15] tracking-[-0.035em]">
        メールを、
        <br />
        静かに。
      </h1>
      <p className="mt-5 text-[13px] leading-6 text-muted">
        senaf.me の独自ドメインメールを扱うための、プライベートな Web
        メールクライアントです。
      </p>

      <form action={signInWithGoogle} className="mt-10">
        <button
          type="submit"
          className="group flex h-11 w-full items-center justify-center gap-3 rounded-[5px] border border-line bg-white px-4 text-[13px] font-medium text-ink transition-colors duration-150 hover:border-zinc-300 hover:bg-hover"
        >
          <span
            aria-hidden="true"
            className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line text-[10px] font-semibold"
          >
            G
          </span>
          Google でサインイン
          <span className="ml-auto text-[10px] text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5">
            →
          </span>
        </button>
      </form>

      <div className="mt-8 border-t border-line pt-6">
        <div className="flex items-start gap-2.5 text-[11px] leading-5 text-muted">
          <Lock size={13} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zinc-400" />
          <p>
            このメールボックスは許可されたアカウント専用です。許可リストにない
            Google アカウントではサインインできません。
          </p>
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-zinc-400">
        <Mail size={12} strokeWidth={1.5} aria-hidden="true" />
        private by design
      </p>
    </motion.div>
  );
}
